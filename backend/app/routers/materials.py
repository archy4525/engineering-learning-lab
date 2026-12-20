"""Textbook (materials) endpoints: report, sections, page reader, search, notes, figures, annotations.

Originals are opened read-only; rendered pages and crops are cached under data/materials_cache.
Files are only served from paths recorded in the database, never from user-supplied paths.
"""
from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import SessionLocal, get_db
from ..models import FigureAnnotation, Material, MaterialFigure, MaterialNote, MaterialPage, MaterialSection, MaterialVideoLink
from ..services import materials_service as ms
from ..services.circuit_recognition import validate_with_solver

router = APIRouter(tags=["materials"])

_scan_state: dict[str, Any] = {"running": False, "progress": 0.0, "message": "", "summary": None, "error": None}
_scan_lock = threading.Lock()


def _material(db: Session, mid: int) -> Material:
    m = db.get(Material, mid)
    if not m:
        raise HTTPException(404, "找不到教材")
    return m


def _figure(db: Session, fid: int) -> MaterialFigure:
    f = db.get(MaterialFigure, fid)
    if not f:
        raise HTTPException(404, "找不到圖片")
    return f


def _safe_cache_file(p: str | None) -> Path:
    if not p:
        raise HTTPException(404, "沒有圖片")
    path = Path(p).resolve()
    root = (get_settings().data_dir / "materials_cache").resolve()
    if root not in path.parents or not path.is_file():
        raise HTTPException(404, "圖片不存在")
    return path


# ----------------------------------------------------------------------------- scan & report
@router.get("/materials")
def list_materials(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    return [{"id": m.id, "file_name": m.file_name, "title": m.title, "domain": m.domain, "status": m.status,
             "page_count": m.page_count, "text_pages": m.text_pages, "ocr_pages": m.ocr_pages}
            for m in db.scalars(select(Material).order_by(Material.file_name))]


@router.get("/materials/report")
def report(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    return ms.material_report(db)


class ScanRequest(BaseModel):
    force: bool = False


def _run_scan(force: bool) -> None:
    db = SessionLocal()
    try:
        def prog(frac: float, msg: str) -> None:
            _scan_state.update(progress=round(frac, 4), message=msg)

        _scan_state["summary"] = ms.scan_materials(db, prog, force=force)
        _scan_state.update(progress=1.0, message="完成")
    except Exception as e:  # noqa: BLE001
        _scan_state["error"] = str(e)[:300]
    finally:
        db.close()
        _scan_state["running"] = False


@router.post("/materials/scan")
def start_scan(req: ScanRequest) -> dict[str, Any]:
    with _scan_lock:
        if _scan_state["running"]:
            return {"started": False, "state": _scan_state}
        _scan_state.update(running=True, progress=0.0, message="開始掃描", summary=None, error=None, started_at=time.time())
        threading.Thread(target=_run_scan, args=(req.force,), daemon=True).start()
    return {"started": True, "state": _scan_state}


@router.get("/materials/scan/status")
def scan_status() -> dict[str, Any]:
    return _scan_state


# ----------------------------------------------------------------------------- reader
@router.get("/materials/{mid}")
def material_detail(mid: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    m = _material(db, mid)
    secs = db.scalars(select(MaterialSection).where(MaterialSection.material_id == mid).order_by(MaterialSection.start_page, MaterialSection.level)).all()
    return {
        "id": m.id, "file_name": m.file_name, "title": m.title, "domain": m.domain, "page_count": m.page_count,
        "sections": [{"id": s.id, "level": s.level, "code": s.code, "title": s.title, "start_page": s.start_page,
                      "end_page": s.end_page, "printed_page": s.printed_page, "video_chapter_title": s.video_chapter_title,
                      "video_start_sec": s.video_start_sec, "mapping_confidence": s.mapping_confidence,
                      "suitability": s.suitability, "stats": s.stats} for s in secs],
    }


@router.get("/materials/{mid}/pages/{page_no}")
def page_detail(mid: int, page_no: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    _material(db, mid)
    p = db.scalar(select(MaterialPage).where(MaterialPage.material_id == mid, MaterialPage.page_no == page_no))
    if not p:
        raise HTTPException(404, "頁碼超出範圍")
    figs = db.scalars(select(MaterialFigure).where(MaterialFigure.material_id == mid, MaterialFigure.page_no == page_no)
                      .order_by(MaterialFigure.figure_index)).all()
    sec = db.scalar(select(MaterialSection).where(MaterialSection.material_id == mid, MaterialSection.level == 1,
                                                  MaterialSection.code == p.chapter_code)) if p.chapter_code else None
    return {
        "page_no": p.page_no, "printed_page": p.printed_page, "chapter_code": p.chapter_code, "text": p.text,
        "text_source": p.text_source, "headings": p.headings, "terms": p.terms,
        "chapter": {"title": sec.title, "video_chapter_title": sec.video_chapter_title, "video_start_sec": sec.video_start_sec,
                    "mapping_confidence": sec.mapping_confidence} if sec else None,
        "figures": [_figure_summary(f) for f in figs],
    }


@router.get("/materials/{mid}/pages/{page_no}/image")
def page_image(mid: int, page_no: int, dpi: int = Query(110, ge=50, le=200), db: Session = Depends(get_db)) -> FileResponse:
    m = _material(db, mid)
    if m.file_type != "pdf" or not (1 <= page_no <= m.page_count):
        raise HTTPException(404, "頁碼超出範圍")
    cache = get_settings().data_dir / "materials_cache" / m.sha256[:16] / "pages"
    cache.mkdir(parents=True, exist_ok=True)
    out = cache / f"p{page_no:04d}_{dpi}.png"
    if not out.exists():
        import pymupdf

        src = Path(m.file_path)
        if not src.is_file():
            raise HTTPException(410, "原始教材檔案已移動或刪除，請重新掃描")
        with pymupdf.open(src) as doc:
            doc[page_no - 1].get_pixmap(dpi=dpi).save(out)
    return FileResponse(out, media_type="image/png", headers={"Cache-Control": "max-age=86400"})


@router.get("/materials/{mid}/search")
def search(mid: int, q: str = Query(..., min_length=1, max_length=100), db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    _material(db, mid)
    hits = []
    for p in db.scalars(select(MaterialPage).where(MaterialPage.material_id == mid).order_by(MaterialPage.page_no)):
        flat = p.text.replace("\n", "")
        i = flat.find(q)
        if i >= 0:
            hits.append({"page_no": p.page_no, "printed_page": p.printed_page, "count": flat.count(q),
                         "snippet": flat[max(0, i - 30): i + len(q) + 30]})
        if len(hits) >= 200:
            break
    return hits


class NoteIn(BaseModel):
    page_no: int = Field(ge=1)
    kind: Literal["note", "bookmark", "highlight"]
    content: str = Field(default="", max_length=5000)
    rect: list[float] | None = None
    color: str | None = Field(default=None, max_length=20)


@router.get("/materials/{mid}/notes")
def list_notes(mid: int, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    return [{"id": n.id, "page_no": n.page_no, "kind": n.kind, "content": n.content, "rect": n.rect, "color": n.color,
             "created_at": n.created_at.isoformat()}
            for n in db.scalars(select(MaterialNote).where(MaterialNote.material_id == mid).order_by(MaterialNote.page_no))]


@router.post("/materials/{mid}/notes")
def add_note(mid: int, note: NoteIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    _material(db, mid)
    n = MaterialNote(material_id=mid, **note.model_dump())
    db.add(n)
    db.commit()
    return {"id": n.id}


@router.delete("/materials/notes/{nid}")
def delete_note(nid: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    n = db.get(MaterialNote, nid)
    if n:
        db.delete(n)
        db.commit()
    return {"ok": True}


# ----------------------------------------------------------------------------- figures
def _figure_summary(f: MaterialFigure) -> dict[str, Any]:
    rec = f.recognition or {}
    return {
        "id": f.id, "material_id": f.material_id, "page_no": f.page_no, "figure_index": f.figure_index,
        "caption": f.caption, "confidence": f.confidence, "review_status": f.review_status,
        "component_types": rec.get("component_types", []), "component_list": rec.get("component_list", []),
        "solver_status": (f.solver_report or {}).get("status"),
    }


@router.get("/materials/{mid}/figures")
def list_figures(mid: int, chapter: str | None = None, solvable: bool | None = None, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    _material(db, mid)
    stmt = select(MaterialFigure).where(MaterialFigure.material_id == mid).order_by(MaterialFigure.page_no, MaterialFigure.figure_index)
    if chapter:
        sec = db.scalar(select(MaterialSection).where(MaterialSection.material_id == mid, MaterialSection.level == 1, MaterialSection.code == chapter))
        if not sec:
            raise HTTPException(404, "找不到章節")
        stmt = stmt.where(MaterialFigure.page_no.between(sec.start_page, sec.end_page))
    figs = [_figure_summary(f) for f in db.scalars(stmt)]
    if solvable is not None:
        figs = [f for f in figs if (f["solver_status"] == "ok") == solvable]
    return figs


def _annotation_out(a: FigureAnnotation) -> dict[str, Any]:
    return {"id": a.id, "task_type": a.task_type, "prompt": a.prompt, "answer_key": a.answer_key, "origin": a.origin,
            "verified": a.verified, "status": a.status}


@router.get("/figures/{fid}")
def figure_detail(fid: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    f = _figure(db, fid)
    m = db.get(Material, f.material_id)
    sec = db.scalar(select(MaterialSection).where(MaterialSection.material_id == f.material_id, MaterialSection.level == 1,
                                                  MaterialSection.start_page <= f.page_no, MaterialSection.end_page >= f.page_no))
    page = db.scalar(select(MaterialPage).where(MaterialPage.material_id == f.material_id, MaterialPage.page_no == f.page_no))
    link = db.scalar(select(MaterialVideoLink).where(MaterialVideoLink.material_section_id == sec.id)) if sec else None
    anns = db.scalars(select(FigureAnnotation).where(FigureAnnotation.figure_id == fid, FigureAnnotation.status == "ACTIVE")).all()
    return {
        **_figure_summary(f),
        "bbox": f.bbox, "page_size": f.page_size,
        "circuit": f.circuit_json, "recognition": f.recognition, "solver_report": f.solver_report,
        "regions": ms.figure_regions(f),
        "annotations": [_annotation_out(a) for a in anns],
        "source": {
            "file_name": m.file_name if m else None, "pdf_page": f.page_no,
            "printed_page": page.printed_page if page else None,
            "chapter_code": sec.code if sec else None, "chapter_title": sec.title if sec else None,
            "video_chapter_title": sec.video_chapter_title if sec else None,
            "video_start_sec": sec.video_start_sec if sec else None,
            "video_mapping_confidence": sec.mapping_confidence if sec else None,
            "video_mapping_note": link.discrepancy_note if link else None,
        },
    }


@router.get("/figures/{fid}/image")
def figure_image(fid: int, db: Session = Depends(get_db)) -> FileResponse:
    f = _figure(db, fid)
    return FileResponse(_safe_cache_file(f.image_path), media_type="image/png", headers={"Cache-Control": "max-age=86400"})


class CircuitIn(BaseModel):
    circuit: dict[str, Any]


@router.put("/figures/{fid}/circuit")
def update_figure_circuit(fid: int, body: CircuitIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Save a manually corrected reconstruction. Any edit resets the review to UNCONFIRMED."""
    f = _figure(db, fid)
    c = body.circuit
    if not isinstance(c.get("components"), list) or not isinstance(c.get("wires"), list):
        raise HTTPException(422, "電路 JSON 格式錯誤")
    if len(c["components"]) > 300 or len(c["wires"]) > 600:
        raise HTTPException(422, "電路過大")
    f.circuit_json = c
    f.solver_report = validate_with_solver(c)
    f.review_status = "UNCONFIRMED"
    db.commit()
    return {"solver_report": f.solver_report, "review_status": f.review_status}


class ReviewIn(BaseModel):
    status: Literal["CONFIRMED", "REJECTED", "UNCONFIRMED"]


@router.post("/figures/{fid}/review")
def review_figure(fid: int, body: ReviewIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    f = _figure(db, fid)
    if body.status == "CONFIRMED" and (f.solver_report or {}).get("status") not in ("ok", "open", "no_source"):
        raise HTTPException(409, "求解器尚未通過（缺少數值或電路無法求解），不能確認為正確答案")
    f.review_status = body.status
    db.commit()
    return {"review_status": f.review_status}


class AnnotationIn(BaseModel):
    task_type: Literal["select_all", "label", "polarity", "current_direction", "point", "custom"]
    prompt: str = Field(min_length=1, max_length=500)
    answer_key: dict[str, Any]


@router.post("/figures/{fid}/annotations")
def add_annotation(fid: int, body: AnnotationIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    _figure(db, fid)
    a = FigureAnnotation(figure_id=fid, task_type=body.task_type, prompt=body.prompt, answer_key=body.answer_key,
                         origin="manual", verified=False)
    db.add(a)
    db.commit()
    return _annotation_out(a)


class VerifyIn(BaseModel):
    verified: bool


@router.post("/annotations/{aid}/verify")
def verify_annotation(aid: int, body: VerifyIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    a = db.get(FigureAnnotation, aid)
    if not a:
        raise HTTPException(404, "找不到標註")
    a.verified = body.verified
    db.commit()
    return _annotation_out(a)


@router.delete("/annotations/{aid}")
def delete_annotation(aid: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    a = db.get(FigureAnnotation, aid)
    if a:
        a.status = "DELETED"
        db.commit()
    return {"ok": True}
