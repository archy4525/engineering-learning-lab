"""Phase 3 & 4 routes: courses, video/subtitle/text import, chapter editing, transcript viewer & export."""
from __future__ import annotations

import re
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import Chapter, Concept, Course, Question, TranscriptSegment, Video
from ..services.chapter_service import (
    assign_segments,
    fixed_length_chapters,
    format_timestamp,
    parse_description_timeline,
)
from ..services.pipeline_service import create_preset_course
from ..services.subtitle_service import (
    export_transcript,
    extract_youtube_id,
    parse_plain_text,
    parse_srt_or_vtt,
    to_traditional_tw,
)

router = APIRouter(tags=["courses-videos"])

SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def _jump_url(video: Video | None, start_sec: float | None) -> str | None:
    if not video or not video.youtube_id:
        return None
    t = max(0, int((start_sec or 0) - 5))
    return f"https://www.youtube.com/watch?v={video.youtube_id}&t={t}s"


def _chapter_dict(c: Chapter, video: Video | None = None) -> dict[str, Any]:
    return {
        "id": c.id,
        "video_id": c.video_id,
        "chapter_code": c.chapter_code,
        "order_index": c.order_index,
        "title": c.title,
        "section": c.section,
        "start_sec": c.start_sec,
        "end_sec": c.end_sec,
        "start_label": format_timestamp(c.start_sec),
        "end_label": format_timestamp(c.end_sec) if c.end_sec is not None else None,
        "source": c.source,
        "is_teaching": c.is_teaching,
        "analysis_status": c.analysis_status,
        "question_status": c.question_status,
        "jump_url": _jump_url(video, c.start_sec),
    }


@router.get("/courses")
def list_courses(db: Session = Depends(get_db)):
    courses = db.query(Course).order_by(Course.created_at.desc()).all()
    out = []
    for c in courses:
        vids = db.query(Video).filter(Video.course_id == c.id).all()
        vid_ids = [v.id for v in vids]
        ch_count = db.query(Chapter).filter(Chapter.video_id.in_(vid_ids)).count() if vid_ids else 0
        seg_count = db.query(TranscriptSegment).filter(TranscriptSegment.video_id.in_(vid_ids)).count() if vid_ids else 0
        c_count = db.query(Concept).filter(Concept.course_id == c.id).count()
        q_count = db.query(Question).filter(Question.course_id == c.id).count()
        out.append({
            "id": c.id,
            "title": c.title,
            "domain": c.domain,
            "description": c.description,
            "is_demo": c.is_demo,
            "created_at": c.created_at.isoformat() if c.created_at else None,
            "video_count": len(vids),
            "chapter_count": ch_count,
            "segment_count": seg_count,
            "concept_count": c_count,
            "question_count": q_count,
            "videos": [
                {
                    "id": v.id,
                    "title": v.title,
                    "source_type": v.source_type,
                    "source_url": v.source_url,
                    "youtube_id": v.youtube_id,
                    "duration": v.duration,
                    "status": v.status,
                }
                for v in vids
            ],
        })
    return {"courses": out}


@router.get("/courses/{course_id}")
def get_course(course_id: int, db: Session = Depends(get_db)):
    c = db.get(Course, course_id)
    if not c:
        raise HTTPException(404, "找不到課程")
    vids = db.query(Video).filter(Video.course_id == c.id).all()
    videos_out = []
    for v in vids:
        chs = db.query(Chapter).filter(Chapter.video_id == v.id).order_by(Chapter.order_index).all()
        videos_out.append({
            "id": v.id,
            "title": v.title,
            "source_type": v.source_type,
            "source_url": v.source_url,
            "youtube_id": v.youtube_id,
            "duration": v.duration,
            "status": v.status,
            "chapters": [_chapter_dict(ch, v) for ch in chs],
        })
    return {
        "id": c.id,
        "title": c.title,
        "domain": c.domain,
        "description": c.description,
        "is_demo": c.is_demo,
        "videos": videos_out,
    }


@router.delete("/courses/{course_id}")
def delete_course(course_id: int, db: Session = Depends(get_db)):
    c = db.get(Course, course_id)
    if not c:
        raise HTTPException(404, "找不到課程")
    db.delete(c)
    db.commit()
    return {"deleted": True, "course_id": course_id}


@router.post("/courses/preset/electrical")
def seed_preset_electrical(with_demo: bool = True, db: Session = Depends(get_db)):
    """One-click create the preset Electrical Engineering course (zhL1567ebgo, 48 chapters)."""
    return create_preset_course(db, with_demo_content=with_demo)


class YouTubeImportRequest(BaseModel):
    url: str
    title: str | None = None
    domain: str = "electrical_engineering"
    description_timeline: str | None = None
    duration_sec: float | None = None


@router.post("/videos/import/youtube")
def import_youtube(req: YouTubeImportRequest, db: Session = Depends(get_db)):
    yt_id = extract_youtube_id(req.url)
    if not yt_id:
        raise HTTPException(400, "無法辨識 YouTube 影片網址或 ID")

    # If user pastes the preset electrical engineering video, automatically load the 48-chapter preset!
    if yt_id == "zhL1567ebgo" and not req.description_timeline:
        res = create_preset_course(db, with_demo_content=True)
        return {"mode": "preset", **res}

    title = (req.title or f"YouTube 課程 ({yt_id})").strip()
    duration = req.duration_sec
    desc_text = req.description_timeline or ""

    # Best-effort metadata via yt-dlp without downloading video bytes (graceful offline fallback)
    if not req.title or not duration:
        try:
            import yt_dlp
            with yt_dlp.YoutubeDL({"quiet": True, "skip_download": True, "no_warnings": True}) as ydl:
                info = ydl.extract_info(f"https://www.youtube.com/watch?v={yt_id}", download=False)
                if info:
                    title = req.title or info.get("title") or title
                    duration = duration or float(info.get("duration") or 0) or None
                    if not desc_text and info.get("description"):
                        desc_text = info["description"]
        except Exception:
            pass

    course = Course(title=title, domain=req.domain, description=f"由 YouTube 匯入：{req.url}")
    db.add(course)
    db.flush()

    video = Video(
        course_id=course.id,
        source_type="youtube",
        source_url=f"https://www.youtube.com/watch?v={yt_id}",
        youtube_id=yt_id,
        title=title,
        duration=duration,
        status="READY",
    )
    db.add(video)
    db.flush()

    parsed_chs = parse_description_timeline(desc_text, duration=duration) if desc_text else []
    if not parsed_chs:
        parsed_chs = [
            {"order": 0, "code": "CH-001", "title": title, "start_sec": 0.0, "end_sec": duration, "source": "auto", "teaching": True}
        ]
    for ch in parsed_chs:
        db.add(
            Chapter(
                video_id=video.id,
                chapter_code=ch["code"],
                order_index=ch["order"],
                title=ch["title"],
                start_sec=ch["start_sec"],
                end_sec=ch.get("end_sec"),
                source=ch.get("source", "description"),
                is_teaching=ch.get("teaching", True),
                status="READY",
            )
        )
    db.commit()
    return {"course_id": course.id, "video_id": video.id, "youtube_id": yt_id, "title": title, "chapters": len(parsed_chs)}


class TextSubtitleImportRequest(BaseModel):
    title: str = Field(..., min_length=1)
    content: str = Field(..., min_length=1)
    format: str = "auto"  # auto | srt | vtt | txt
    domain: str = "electrical_engineering"
    convert_simplified: bool = True
    youtube_url: str | None = None


@router.post("/videos/import/text")
def import_text_or_subtitle(req: TextSubtitleImportRequest, db: Session = Depends(get_db)):
    fmt = req.format.lower()
    if fmt == "auto":
        fmt = "srt" if "-->" in req.content else "txt"

    segs = (
        parse_srt_or_vtt(req.content, convert_tw=req.convert_simplified)
        if fmt in ("srt", "vtt")
        else parse_plain_text(req.content, convert_tw=req.convert_simplified)
    )
    if not segs:
        raise HTTPException(400, "無法從內容解析出有效字幕或逐字稿段落")

    yt_id = extract_youtube_id(req.youtube_url) if req.youtube_url else None
    duration = max(s["end_sec"] for s in segs)

    course = Course(title=req.title, domain=req.domain, description=f"由{fmt.upper()}字幕／逐字稿匯入")
    db.add(course)
    db.flush()

    video = Video(
        course_id=course.id,
        source_type="subtitle" if fmt in ("srt", "vtt") else "text",
        source_url=req.youtube_url,
        youtube_id=yt_id,
        title=req.title,
        duration=duration,
        status="READY",
    )
    db.add(video)
    db.flush()

    # Auto fixed-length blocks (~10 min each, or single chapter for short transcripts)
    blocks = fixed_length_chapters(max(duration, 1.0), minutes=10.0)
    ch_rows = []
    for b in blocks:
        row = Chapter(
            video_id=video.id,
            chapter_code=b["code"],
            order_index=b["order"],
            title=b["title"] if len(blocks) > 1 else req.title,
            start_sec=b["start_sec"],
            end_sec=b["end_sec"],
            source="semantic",
            is_teaching=True,
            status="READY",
        )
        db.add(row)
        ch_rows.append(row)
    db.flush()

    mapping = assign_segments(segs, [{"order": c.order_index, "start_sec": c.start_sec, "end_sec": c.end_sec} for c in ch_rows])
    ch_by_order = {c.order_index: c.id for c in ch_rows}
    seg_to_ch = {}
    for ord_i, idxs in mapping.items():
        for si in idxs:
            seg_to_ch[si] = ch_by_order[ord_i]

    for i, s in enumerate(segs):
        db.add(
            TranscriptSegment(
                video_id=video.id,
                chapter_id=seg_to_ch.get(i),
                seg_index=i,
                start_sec=s["start_sec"],
                end_sec=s["end_sec"],
                text_raw=s["text_raw"],
                text_clean=s["text_raw"],
                source="subtitle_upload",
                language="zh-TW",
                status="RAW",
            )
        )
    db.commit()
    return {"course_id": course.id, "video_id": video.id, "segments": len(segs), "chapters": len(ch_rows)}


@router.post("/videos/import/upload")
async def import_media_upload(
    file: UploadFile = File(...),
    title: str = Form(""),
    domain: str = Form("electrical_engineering"),
    convert_simplified: bool = Form(True),
    db: Session = Depends(get_db),
):
    """Upload a local subtitle (.srt/.vtt/.txt) or video/audio file safely under data/uploads."""
    orig = Path(file.filename or "upload.bin").name
    safe = SAFE_NAME_RE.sub("_", orig)
    ext = Path(safe).suffix.lower()

    allowed_sub = {".srt", ".vtt", ".txt"}
    allowed_media = {".mp4", ".mkv", ".mov", ".webm", ".mp3", ".wav", ".m4a"}
    if ext not in allowed_sub and ext not in allowed_media:
        raise HTTPException(400, f"不支援的檔案格式：{ext}")

    raw_bytes = await file.read()
    if len(raw_bytes) > 250 * 1024 * 1024:
        raise HTTPException(413, "檔案超過 250 MB 上限")

    if ext in allowed_sub:
        text = raw_bytes.decode("utf-8-sig", errors="replace")
        return import_text_or_subtitle(
            TextSubtitleImportRequest(
                title=title or Path(orig).stem,
                content=text,
                format=ext.lstrip("."),
                domain=domain,
                convert_simplified=convert_simplified,
            ),
            db=db,
        )

    s = get_settings()
    upload_dir = (s.data_dir / "uploads").resolve()
    upload_dir.mkdir(parents=True, exist_ok=True)
    dest = (upload_dir / f"{uuid.uuid4().hex[:10]}_{safe}").resolve()
    if upload_dir not in dest.parents:
        raise HTTPException(400, "非法檔案路徑")
    dest.write_bytes(raw_bytes)

    course = Course(title=title or Path(orig).stem, domain=domain, description=f"本機上傳檔案：{orig}")
    db.add(course)
    db.flush()
    video = Video(
        course_id=course.id,
        source_type="upload",
        local_path=str(dest),
        title=title or Path(orig).stem,
        status="READY",
    )
    db.add(video)
    db.flush()
    db.add(Chapter(video_id=video.id, chapter_code="CH-001", order_index=0, title=video.title, start_sec=0.0, source="auto"))
    db.commit()
    return {"course_id": course.id, "video_id": video.id, "filename": dest.name, "size_bytes": len(raw_bytes)}


# ---------------------------------------------------------------- Chapters & Transcripts
@router.get("/videos/{video_id}/chapters")
def list_video_chapters(video_id: int, db: Session = Depends(get_db)):
    v = db.get(Video, video_id)
    if not v:
        raise HTTPException(404, "找不到影片")
    chs = db.query(Chapter).filter(Chapter.video_id == video_id).order_by(Chapter.order_index).all()
    return {"video_id": video_id, "chapters": [_chapter_dict(c, v) for c in chs]}


class ChapterEditItem(BaseModel):
    id: int | None = None
    title: str
    section: str | None = None
    start_sec: float
    end_sec: float | None = None
    is_teaching: bool = True


@router.put("/videos/{video_id}/chapters")
def update_video_chapters(video_id: int, items: list[ChapterEditItem], db: Session = Depends(get_db)):
    v = db.get(Video, video_id)
    if not v:
        raise HTTPException(404, "找不到影片")
    items_sorted = sorted(items, key=lambda x: x.start_sec)
    existing = {c.id: c for c in db.query(Chapter).filter(Chapter.video_id == video_id).all()}
    kept_ids = set()
    teach_n = 0
    for idx, it in enumerate(items_sorted):
        end_s = it.end_sec if it.end_sec is not None else (items_sorted[idx + 1].start_sec if idx + 1 < len(items_sorted) else v.duration)
        if it.is_teaching:
            teach_n += 1
            code = f"CH-{teach_n:03d}"
        else:
            code = f"META-{idx:02d}"
        if it.id and it.id in existing:
            row = existing[it.id]
            row.order_index = idx
            row.chapter_code = code
            row.title = it.title
            row.section = it.section
            row.start_sec = it.start_sec
            row.end_sec = end_s
            row.is_teaching = it.is_teaching
            row.source = "user"
            kept_ids.add(row.id)
        else:
            row = Chapter(
                video_id=video_id,
                chapter_code=code,
                order_index=idx,
                title=it.title,
                section=it.section,
                start_sec=it.start_sec,
                end_sec=end_s,
                is_teaching=it.is_teaching,
                source="user",
            )
            db.add(row)
            db.flush()
            kept_ids.add(row.id)
    for cid, row in existing.items():
        if cid not in kept_ids:
            db.delete(row)
    db.commit()
    chs = db.query(Chapter).filter(Chapter.video_id == video_id).order_by(Chapter.order_index).all()
    return {"video_id": video_id, "chapters": [_chapter_dict(c, v) for c in chs]}


@router.get("/videos/{video_id}/transcript")
def get_transcript(
    video_id: int,
    chapter_id: int | None = None,
    q: str | None = None,
    db: Session = Depends(get_db),
):
    v = db.get(Video, video_id)
    if not v:
        raise HTTPException(404, "找不到影片")
    query = db.query(TranscriptSegment).filter(TranscriptSegment.video_id == video_id)
    if chapter_id is not None:
        query = query.filter(TranscriptSegment.chapter_id == chapter_id)
    segs = query.order_by(TranscriptSegment.start_sec, TranscriptSegment.seg_index).all()
    if q:
        ql = q.lower()
        segs = [s for s in segs if ql in (s.text_edited or s.text_clean or s.text_raw or "").lower()]
    return {
        "video": {"id": v.id, "title": v.title, "youtube_id": v.youtube_id},
        "segments": [
            {
                "id": s.id,
                "chapter_id": s.chapter_id,
                "seg_index": s.seg_index,
                "start_sec": s.start_sec,
                "end_sec": s.end_sec,
                "time_label": format_timestamp(s.start_sec),
                "text_raw": s.text_raw,
                "text_clean": s.text_clean,
                "text_edited": s.text_edited,
                "text": s.text_edited or s.text_clean or s.text_raw,
                "terms": s.terms or [],
                "status": s.status,
                "jump_url": _jump_url(v, s.start_sec),
            }
            for s in segs
        ],
    }


class SegmentUpdateRequest(BaseModel):
    text_edited: str
    convert_simplified: bool = False


@router.put("/transcript/{seg_id}")
def update_segment(seg_id: int, req: SegmentUpdateRequest, db: Session = Depends(get_db)):
    seg = db.get(TranscriptSegment, seg_id)
    if not seg:
        raise HTTPException(404, "找不到逐字稿段落")
    seg.text_edited = to_traditional_tw(req.text_edited) if req.convert_simplified else req.text_edited
    seg.status = "EDITED"
    db.commit()
    return {"id": seg.id, "text_edited": seg.text_edited, "status": seg.status}


@router.get("/videos/{video_id}/transcript/export")
def export_video_transcript(
    video_id: int,
    format: str = Query("txt", pattern="^(txt|srt|md|json)$"),
    db: Session = Depends(get_db),
):
    v = db.get(Video, video_id)
    if not v:
        raise HTTPException(404, "找不到影片")
    segs = (
        db.query(TranscriptSegment)
        .filter(TranscriptSegment.video_id == video_id)
        .order_by(TranscriptSegment.start_sec, TranscriptSegment.seg_index)
        .all()
    )
    rows = [
        {
            "seg_index": s.seg_index,
            "start_sec": s.start_sec,
            "end_sec": s.end_sec,
            "text_raw": s.text_raw,
            "text_clean": s.text_clean,
            "text_edited": s.text_edited,
        }
        for s in segs
    ]
    body, media_type = export_transcript(rows, format, title=v.title)
    return PlainTextResponse(content=body, media_type=media_type)
