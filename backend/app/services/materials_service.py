"""Textbook / material scanning and analysis (runs fully locally, no API calls).

Original files are opened read-only and never modified. Results are cached by SHA-256 so the same
file is analysed once; new or changed files are analysed incrementally.
"""
from __future__ import annotations

import hashlib
import logging
import re
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import PROJECT_ROOT, get_settings
from ..models import (
    FigureAnnotation, Material, MaterialFigure, MaterialPage, MaterialSection, MaterialVideoLink,
)
from . import circuit_recognition as cr
from .chapter_service import load_preset

log = logging.getLogger(__name__)

EXTRACTOR_VERSION = 4
SUPPORTED = {".pdf", ".pptx", ".docx", ".txt", ".md", ".png", ".jpg", ".jpeg", ".srt", ".vtt"}
SKIP_DIRS = {".venv", "node_modules", "data", ".git", "__pycache__", "dist", "video-learning-lab"}

HEADER_RE = re.compile(r"第\s*(\d+)\s*部\s*(.+?)\s*·\s*第\s*(\d+)\s*章\s*([^\n]+)")
TERM_PREFIX_RE = re.compile(r"^.*(?:稱為|叫做|就是|叫|稱|即|為|是|的|這|與|和|或|及|在|把|用|處)")
CHAPTER_RE = re.compile(r"^第\s*(\d+)\s*章\s*(.+)$")
SECTION_RE = re.compile(r"^(\d{1,2})-(\d{1,2})\s+(\S.{0,40})$")
TERM_RE = re.compile(r"([\u4e00-\u9fff]{2,10})（([A-Za-z][A-Za-z0-9 \-'’]{1,48})）")
DYNAMIC_KEYWORDS = ["暫態", "充電", "放電", "時間常數", "交流", "正弦", "相量", "頻率", "波", "振盪", "RC", "RL", "RLC",
                    "二階", "電磁波", "傳輸線", "天線", "頻率響應", "感應", "磁生電"]
DC_KEYWORDS = ["電阻", "串聯", "並聯", "分壓", "分流", "克希荷夫", "節點", "迴路", "戴維寧", "諾頓", "重疊", "最大功率", "歐姆"]


def sha256_file(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            b = f.read(chunk)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def discover_files(roots: list[Path] | None = None) -> list[Path]:
    roots = roots or get_settings().material_roots
    found: list[Path] = []
    seen: set[Path] = set()
    for root in roots:
        if not root.exists():
            continue
        for p in sorted(root.rglob("*")):
            if any(part in SKIP_DIRS for part in p.relative_to(root).parts[:-1]):
                continue
            if p.is_file() and p.suffix.lower() in SUPPORTED and p.resolve() not in seen:
                # never scan the app's own folder (except its materials/ dir)
                rp = p.resolve()
                if PROJECT_ROOT in rp.parents and (PROJECT_ROOT / "materials") not in rp.parents:
                    continue
                seen.add(rp)
                found.append(rp)
    return found


def guess_domain(title: str, text: str) -> str:
    t = title + text[:3000]
    if "電磁" in t:
        return "electromagnetics"
    if "電子學" in t:
        return "electronics"
    if "電路" in t:
        return "circuits"
    return "general"


DOMAIN_SECTION = {"circuits": "電路學", "electronics": "電子學", "electromagnetics": "電磁學"}


def _printed_page(page, text: str) -> str | None:  # noqa: ANN001
    h = page.rect.height
    for b in page.get_text("dict")["blocks"]:
        for line in b.get("lines", []):
            for s in line["spans"]:
                t = s["text"].strip()
                if t.isdigit() and len(t) <= 4 and (s["bbox"][1] > h * 0.9 or s["bbox"][3] < h * 0.08):
                    return t
    return None


def _count_formulas(page) -> int:  # noqa: ANN001
    lines = set()
    for b in page.get_text("dict")["blocks"]:
        for line in b.get("lines", []):
            for s in line["spans"]:
                if s["font"].startswith("KaTeX"):
                    lines.add(round(s["bbox"][1] / 8))
    return len(lines)


def _ocr_page(page) -> str:  # noqa: ANN001
    try:
        from rapidocr_onnxruntime import RapidOCR  # lazy: heavy import
        import numpy as np

        pix = page.get_pixmap(dpi=150)
        img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
        if pix.n == 4:
            img = img[:, :, :3]
        engine = RapidOCR()
        result, _ = engine(img)
        return "\n".join(r[1] for r in (result or []))
    except Exception as e:  # noqa: BLE001
        log.warning("OCR failed: %s", e)
        return ""


def analyse_pdf(db: Session, mat: Material, path: Path, progress: Callable[[float, str], None] | None = None,
                cache_dir: Path | None = None) -> None:
    import pymupdf

    doc = pymupdf.open(path)
    mat.page_count = doc.page_count
    cache_dir = cache_dir or (get_settings().data_dir / "materials_cache" / mat.sha256[:16])
    cache_dir.mkdir(parents=True, exist_ok=True)
    db.query(MaterialPage).filter_by(material_id=mat.id).delete()
    db.query(MaterialSection).filter_by(material_id=mat.id).delete()
    db.query(MaterialFigure).filter_by(material_id=mat.id).delete()
    db.flush()

    toc = doc.get_toc()
    chapters: dict[int, dict[str, Any]] = {}
    sections: list[dict[str, Any]] = []
    text_pages = ocr_pages = 0
    totals = Counter()
    term_counter: Counter = Counter()
    for pno in range(doc.page_count):
        page = doc[pno]
        text = page.get_text()
        source = "native"
        if len(text.strip()) < 20:
            imgs = page.get_images()
            if imgs:
                text = _ocr_page(page)
                source = "ocr" if text.strip() else "none"
                ocr_pages += 1 if text.strip() else 0
            else:
                source = "none"
        else:
            text_pages += 1
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        chap_no = None
        head = HEADER_RE.search(text[:300])
        if head:
            chap_no = int(head.group(3))
            ch = chapters.setdefault(chap_no, {"part_no": int(head.group(1)), "part": head.group(2).strip(),
                                               "title": _clean_title(head.group(4)), "start": pno + 1, "end": pno + 1})
            ch["part_no"], ch["part"] = int(head.group(1)), head.group(2).strip()
            ch["end"] = pno + 1
        marker = re.search(r"@@ch(\d+)@@", text)
        if marker:
            # chapter start page: the "第 N 章 標題" line here is a heading, not a cross reference
            no = int(marker.group(1))
            ch = chapters.setdefault(no, {"part_no": None, "part": None, "title": "", "start": pno + 1, "end": pno + 1})
            ch["start"] = pno + 1
            ch["end"] = max(ch["end"], pno + 1)
            for ln in lines[:40]:
                m = CHAPTER_RE.match(ln)
                if m and int(m.group(1)) == no:
                    ch["title"] = _clean_title(m.group(2))
                    break
            chap_no = no
        heads = []
        for ln in lines:
            m = SECTION_RE.match(ln)
            if m and (chap_no is None or int(m.group(1)) == chap_no):
                heads.append(ln)
                sections.append({"code": f"{m.group(1)}-{m.group(2)}", "title": m.group(3).strip(), "page": pno + 1,
                                 "chapter": int(m.group(1))})
        examples = text.count("範例")
        video_examples = text.count("影片範例")
        exercises = len(re.findall(r"練習題|習題", text))
        answers = 1 if re.search(r"解答|詳解", text) else 0
        derivations = len(re.findall(r"推導|證明|深入一點", text))
        formulas = _count_formulas(page)
        terms = []
        # wrapped body lines are joined, but headings stay separate so they never glue onto a term
        joined = "".join(f"\n{ln}\n" if SECTION_RE.match(ln) or CHAPTER_RE.match(ln) else ln for ln in lines)
        for m in TERM_RE.finditer(joined):
            zh = TERM_PREFIX_RE.sub("", m.group(1))
            if len(zh) < 2:
                continue
            pair = f"{zh}（{m.group(2).strip()}）"
            terms.append(pair)
            term_counter[pair] += 1
        figs = cr.recognize_page(page) if len(page.get_drawings()) >= 4 else []
        totals.update({"examples": examples, "video_examples": video_examples, "exercises": exercises,
                       "formula_lines": formulas, "derivations": derivations, "answers_pages": answers,
                       "circuit_figures": len([f for f in figs if f["circuit"]["components"]])})
        db.add(MaterialPage(material_id=mat.id, page_no=pno + 1, printed_page=_printed_page(page, text),
                            chapter_code=f"ch{chap_no:02d}" if chap_no else None, text=text, text_source=source,
                            headings=heads, terms=sorted(set(terms)), example_count=examples,
                            exercise_count=exercises, formula_count=formulas, figure_count=len(figs)))
        for f in figs:
            if not f["circuit"]["components"]:
                continue
            x0, y0, x1, y1 = f["bbox"]
            clip = pymupdf.Rect(x0 - 14, y0 - 14, x1 + 14, y1 + 14) & page.rect
            img_path = cache_dir / f"p{pno + 1:04d}_f{f['index']}.png"
            if not img_path.exists():
                page.get_pixmap(dpi=144, clip=clip).save(img_path)
            fig = MaterialFigure(
                material_id=mat.id, page_no=pno + 1, figure_index=f["index"], bbox=[clip.x0, clip.y0, clip.x1, clip.y1],
                page_size=[page.rect.width, page.rect.height], kind="circuit", caption=f["caption"],
                image_path=str(img_path), confidence=f["confidence"], circuit_json=f["circuit"],
                recognition={"component_list": f["component_list"], "problems": f["problems"],
                             "component_types": f["component_types"], "wire_segments": f["wire_segments"],
                             "junction_dots": f["junction_dots"], "ports": f["ports"]},
                solver_report=cr.validate_with_solver(f["circuit"]),
            )
            db.add(fig)
        if progress and pno % 10 == 0:
            progress((pno + 1) / doc.page_count, f"{mat.file_name} 第 {pno + 1}/{doc.page_count} 頁")

    # TOC (if present) gives authoritative chapter titles/pages for circuits book
    toc_titles = [(lvl, title, page) for lvl, title, page in toc]
    # build chapter sections
    chap_sorted = sorted(chapters.items())
    for i, (no, ch) in enumerate(chap_sorted):
        end = ch["end"]
        db.add(MaterialSection(material_id=mat.id, level=1, code=f"ch{no:02d}", title=ch["title"],
                               start_page=ch["start"], end_page=end, printed_page=None,
                               stats={"part": ch["part"], "part_no": ch["part_no"]}))
    for s in sections:
        db.add(MaterialSection(material_id=mat.id, level=2, code=s["code"], title=s["title"], start_page=s["page"],
                               end_page=s["page"], stats={"chapter": s["chapter"]}))
    db.flush()
    _compute_section_stats(db, mat)
    mat.text_pages = text_pages
    mat.ocr_pages = ocr_pages
    mat.report = {
        "toc": toc_titles, "totals": dict(totals), "top_terms": [t for t, _ in term_counter.most_common(60)],
        "needs_ocr_pages": [p.page_no for p in db.scalars(select(MaterialPage).where(
            MaterialPage.material_id == mat.id, MaterialPage.text_source != "native"))],
    }


def _clean_title(t: str) -> str:
    return re.sub(r"[\s　]+", " ", t).strip()[:60]


def _compute_section_stats(db: Session, mat: Material) -> None:
    secs = db.scalars(select(MaterialSection).where(MaterialSection.material_id == mat.id, MaterialSection.level == 1)).all()
    pages = {p.page_no: p for p in db.scalars(select(MaterialPage).where(MaterialPage.material_id == mat.id))}
    figs = db.scalars(select(MaterialFigure).where(MaterialFigure.material_id == mat.id)).all()
    for s in secs:
        rng = range(s.start_page, s.end_page + 1)
        txt = "".join(pages[p].text for p in rng if p in pages)
        sec_figs = [f for f in figs if f.page_no in rng]
        dc_only = [f for f in sec_figs if set(f.recognition.get("component_types", [])) <= {"resistor", "battery", "dc_source", "current_source", "ground"}]
        solvable = [f for f in dc_only if (f.solver_report or {}).get("status") == "ok"]
        dyn_hits = sum(txt.count(k) for k in DYNAMIC_KEYWORDS)
        dc_hits = sum(txt.count(k) for k in DC_KEYWORDS)
        s.printed_page = pages[s.start_page].printed_page if s.start_page in pages else None
        s.stats = {**(s.stats or {}),
                   "pages": len(rng), "examples": sum(pages[p].example_count for p in rng if p in pages),
                   "video_examples": txt.count("影片範例"),
                   "exercises": sum(pages[p].exercise_count for p in rng if p in pages),
                   "formula_lines": sum(pages[p].formula_count for p in rng if p in pages),
                   "circuit_figures": len(sec_figs), "dc_circuit_figures": len(dc_only), "solvable_circuits": len(solvable)}
        s.suitability = {
            "wiring_game": len(dc_only) >= 2 and dc_hits >= 5,
            "labeling_game": len(sec_figs) >= 1,
            "dynamic_simulation": dyn_hits >= 8,
            "reasons": {
                "wiring_game": f"{len(dc_only)} 張純直流電阻電路圖、{len(solvable)} 張可直接求解",
                "labeling_game": f"{len(sec_figs)} 張可辨識電路圖",
                "dynamic_simulation": f"動態關鍵字出現 {dyn_hits} 次",
            },
        }


def _title_score(book_title: str, sub_titles: list[str], video_title: str) -> float:
    r = SequenceMatcher(None, book_title, video_title).ratio()
    if book_title and (book_title in video_title or video_title in book_title):
        r = max(r, 0.9)
    tokens = [t for t in re.split(r"[、與和及,，\s]+", video_title) if len(t) >= 2]
    joined = book_title + "".join(sub_titles)
    if tokens:
        cover = sum(1 for t in tokens if t in joined) / len(tokens)
        r = max(r, 0.8 * cover)
    return r


def map_sections_to_video(db: Session, mat: Material) -> int:
    """Order-preserving alignment (DP) between textbook chapters and preset video chapters, scored by
    title similarity and by the chapter's own section headings. Results stay UNCONFIRMED."""
    preset = load_preset()
    group = DOMAIN_SECTION.get(mat.domain)
    vids = [c for c in preset["chapters"] if c.get("teaching") and (group is None or c.get("section") == group)]
    secs = db.scalars(select(MaterialSection).where(MaterialSection.material_id == mat.id, MaterialSection.level == 1)
                      .order_by(MaterialSection.start_page)).all()
    subs = db.scalars(select(MaterialSection).where(MaterialSection.material_id == mat.id, MaterialSection.level == 2)).all()
    sub_titles = {s.id: [x.title for x in subs if (x.stats or {}).get("chapter") == int(s.code[2:])] for s in secs}
    n, m = len(secs), len(vids)
    score = [[_title_score(secs[i].title, sub_titles[secs[i].id], vids[j]["title"]) for j in range(m)] for i in range(n)]
    THRESH = 0.45
    best = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            take = score[i][j] + best[i + 1][j + 1] if score[i][j] >= THRESH else -1
            best[i][j] = max(take, best[i + 1][j], best[i][j + 1])
    i = j = 0
    matched = 0
    for s in secs:
        db.query(MaterialVideoLink).filter_by(material_section_id=s.id).delete()
        s.video_chapter_title = s.video_start_sec = s.mapping_confidence = None
    while i < n and j < m:
        if score[i][j] >= THRESH and abs(best[i][j] - (score[i][j] + best[i + 1][j + 1])) < 1e-9:
            s, c, r = secs[i], vids[j], score[i][j]
            s.video_chapter_title = c["title"]
            s.video_start_sec = c["start_sec"]
            s.mapping_confidence = round(r, 2)
            note = None if r >= 0.9 else f"標題不完全相同：教材「{s.title}」／影片「{c['title']}」，請人工確認"
            db.add(MaterialVideoLink(material_section_id=s.id, preset_chapter_code=c["code"], confidence=round(r, 2),
                                     method="ordered_title_alignment", discrepancy_note=note))
            matched += 1
            i += 1
            j += 1
        elif best[i][j] == best[i + 1][j]:
            i += 1
        else:
            j += 1
    return matched


def create_annotation_candidates(db: Session, mat: Material) -> int:
    """For each recognised circuit figure, store candidate answer keys (relative coordinates) derived
    from the PDF vector geometry. They stay unverified until a human confirms them."""
    figs = db.scalars(select(MaterialFigure).where(MaterialFigure.material_id == mat.id)).all()
    n = 0
    for f in figs:
        db.query(FigureAnnotation).filter_by(figure_id=f.id, origin="vector_auto").delete()
        regions = figure_regions(f)
        if not regions:
            continue
        resistors = [r for r in regions if r["type"] == "resistor"]
        if resistors:
            db.add(FigureAnnotation(figure_id=f.id, task_type="select_all", prompt="請圈選或點選圖中所有的電阻",
                                    answer_key={"regions": resistors, "match": "all"}, origin="vector_auto"))
            n += 1
        labeled = [r for r in regions if r.get("label") and r["type"] != "ground"]
        if len(labeled) >= 2:
            db.add(FigureAnnotation(figure_id=f.id, task_type="label", prompt="請把標籤拖曳到對應的元件上",
                                    answer_key={"regions": labeled, "labels": [r["label"] for r in labeled]},
                                    origin="vector_auto"))
            n += 1
        sources = [r for r in regions if r["type"] in ("battery", "dc_source")]
        if sources:
            db.add(FigureAnnotation(figure_id=f.id, task_type="polarity", prompt="請標示電源的正極（+）",
                                    answer_key={"regions": sources, "plus_points": [r["pos_point"] for r in sources]},
                                    origin="vector_auto"))
            n += 1
    return n


def figure_regions(f: MaterialFigure) -> list[dict[str, Any]]:
    """Relative-coordinate regions for each recognised component of a figure image."""
    circ = f.circuit_json or {}
    x0, y0, x1, y1 = f.bbox
    w, h = x1 - x0, y1 - y0
    out = []
    for c in circ.get("components", []):
        pts = c.get("pdfTerminals")
        if not pts:
            continue
        xs = [p[0] for p in pts.values()]
        ys = [p[1] for p in pts.values()]
        pad = 9
        rx0, ry0, rx1, ry1 = min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad
        reg = {"id": c["id"], "type": c["type"], "label": c.get("label"),
               "rect": [round((rx0 - x0) / w, 4), round((ry0 - y0) / h, 4), round((rx1 - x0) / w, 4), round((ry1 - y0) / h, 4)]}
        if "pos" in pts:
            reg["pos_point"] = [round((pts["pos"][0] - x0) / w, 4), round((pts["pos"][1] - y0) / h, 4)]
            reg["neg_point"] = [round((pts["neg"][0] - x0) / w, 4), round((pts["neg"][1] - y0) / h, 4)]
        out.append(reg)
    return out


def analyse_text_like(mat: Material, path: Path, db: Session) -> None:
    suffix = path.suffix.lower()
    text = ""
    if suffix in (".txt", ".md", ".srt", ".vtt"):
        text = path.read_text(encoding="utf-8", errors="replace")
        pages = [text]
    elif suffix == ".docx":
        import docx

        d = docx.Document(str(path))
        text = "\n".join(p.text for p in d.paragraphs)
        pages = [text]
    elif suffix == ".pptx":
        from pptx import Presentation

        prs = Presentation(str(path))
        pages = []
        for slide in prs.slides:
            parts = [sh.text_frame.text for sh in slide.shapes if getattr(sh, "has_text_frame", False)]
            pages.append("\n".join(parts))
        text = "\n".join(pages)
    elif suffix in (".png", ".jpg", ".jpeg"):
        try:
            from rapidocr_onnxruntime import RapidOCR

            result, _ = RapidOCR()(str(path))
            text = "\n".join(r[1] for r in (result or []))
        except Exception as e:  # noqa: BLE001
            log.warning("OCR failed for %s: %s", path, e)
        pages = [text]
        mat.ocr_pages = 1
    else:
        pages = [text]
    db.query(MaterialPage).filter_by(material_id=mat.id).delete()
    for i, t in enumerate(pages):
        db.add(MaterialPage(material_id=mat.id, page_no=i + 1, text=t,
                            text_source="ocr" if suffix in (".png", ".jpg", ".jpeg") else "native",
                            terms=sorted({f"{m.group(1)}（{m.group(2)}）" for m in TERM_RE.finditer(t)})))
    mat.page_count = len(pages)
    mat.text_pages = sum(1 for t in pages if t.strip())
    mat.report = {"totals": {"examples": text.count("範例"), "exercises": text.count("習題")}}


def scan_materials(db: Session, progress: Callable[[float, str], None] | None = None, force: bool = False,
                   roots: list[Path] | None = None) -> dict[str, Any]:
    files = discover_files(roots)
    summary = {"found": len(files), "analysed": 0, "cached": 0, "files": []}
    for i, path in enumerate(files):
        digest = sha256_file(path)
        mat = db.scalar(select(Material).where(Material.sha256 == digest))
        if mat and mat.status == "DONE" and mat.version == EXTRACTOR_VERSION and not force:
            if mat.file_path != str(path):
                mat.file_path = str(path)
            summary["cached"] += 1
            summary["files"].append({"file": path.name, "cached": True, "id": mat.id})
            continue
        if not mat:
            mat = Material(file_path=str(path), file_name=path.name, file_type=path.suffix.lower().lstrip("."),
                           sha256=digest, title=path.stem)
            db.add(mat)
            db.flush()
        mat.status = "ANALYSING"
        db.commit()

        def sub(frac: float, msg: str, _i=i) -> None:  # noqa: ANN001
            if progress:
                progress((_i + frac) / max(1, len(files)), msg)

        try:
            if path.suffix.lower() == ".pdf":
                import pymupdf

                with pymupdf.open(path) as d0:
                    meta_title = (d0.metadata or {}).get("title") or path.stem
                    first = d0[0].get_text() if d0.page_count else ""
                mat.title = meta_title
                mat.domain = guess_domain(path.stem + meta_title, first)
                analyse_pdf(db, mat, path, sub)
                db.flush()
                map_sections_to_video(db, mat)
                create_annotation_candidates(db, mat)
            else:
                mat.domain = guess_domain(path.stem, "")
                analyse_text_like(mat, path, db)
            mat.status = "DONE"
            mat.version = EXTRACTOR_VERSION
            mat.source_hash = digest
            db.commit()
            summary["analysed"] += 1
            summary["files"].append({"file": path.name, "cached": False, "id": mat.id})
        except Exception as e:  # noqa: BLE001
            db.rollback()
            mat = db.scalar(select(Material).where(Material.sha256 == digest))
            if mat:
                mat.status = "FAILED"
                mat.report = {"error": str(e)[:500]}
                db.commit()
            log.exception("material analysis failed: %s", path)
            summary["files"].append({"file": path.name, "error": str(e)[:300]})
    return summary


def material_report(db: Session) -> list[dict[str, Any]]:
    out = []
    for m in db.scalars(select(Material).order_by(Material.file_name)):
        secs = db.scalars(select(MaterialSection).where(MaterialSection.material_id == m.id, MaterialSection.level == 1)
                          .order_by(MaterialSection.start_page)).all()
        figs = db.scalars(select(MaterialFigure).where(MaterialFigure.material_id == m.id)).all()
        out.append({
            "id": m.id, "file_name": m.file_name, "title": m.title, "domain": m.domain, "status": m.status,
            "page_count": m.page_count, "text_pages": m.text_pages, "ocr_pages": m.ocr_pages,
            "needs_ocr": len((m.report or {}).get("needs_ocr_pages", [])),
            "totals": (m.report or {}).get("totals", {}), "top_terms": (m.report or {}).get("top_terms", [])[:30],
            "circuit_figures": len(figs),
            "solvable_circuits": sum(1 for f in figs if (f.solver_report or {}).get("status") == "ok"),
            "high_confidence_figures": sum(1 for f in figs if f.confidence >= 0.85),
            "chapters": [{
                "id": s.id, "code": s.code, "title": s.title, "start_page": s.start_page, "end_page": s.end_page,
                "printed_page": s.printed_page, "part": (s.stats or {}).get("part"), "stats": s.stats,
                "suitability": s.suitability, "video_chapter_title": s.video_chapter_title,
                "video_start_sec": s.video_start_sec, "mapping_confidence": s.mapping_confidence,
            } for s in secs],
        })
    return out
