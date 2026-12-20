"""Phase 4 & 5 routes: resumable processing jobs, OpenAI cost confirmation gate, API cost ledger."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import ApiUsage, ProcessingJob, ProcessingStep, Video
from ..services.pipeline_service import create_pipeline_job, start_job_background

router = APIRouter(tags=["processing-costs"])


def _job_dict(job: ProcessingJob, db: Session) -> dict:
    steps = db.query(ProcessingStep).filter(ProcessingStep.job_id == job.id).order_by(ProcessingStep.order_index).all()
    video = db.get(Video, job.video_id)
    return {
        "id": job.id,
        "video_id": job.video_id,
        "video_title": video.title if video else f"Video #{job.video_id}",
        "job_type": job.job_type,
        "status": job.status,
        "current_step": job.current_step,
        "progress": job.progress,
        "message": job.message,
        "error": job.error,
        "options": job.options or {},
        "needs_confirmation": job.needs_confirmation,
        "created_at": job.created_at.isoformat() if job.created_at else None,
        "finished_at": job.finished_at.isoformat() if job.finished_at else None,
        "steps": [
            {
                "id": st.id,
                "key": st.key,
                "name_zh": st.name_zh,
                "status": st.status,
                "progress": st.progress,
                "message": st.message,
                "detail": st.detail,
            }
            for st in steps
        ],
    }


@router.get("/jobs")
def list_jobs(db: Session = Depends(get_db)):
    jobs = db.query(ProcessingJob).order_by(ProcessingJob.created_at.desc()).limit(30).all()
    return {"jobs": [_job_dict(j, db) for j in jobs]}


class StartJobRequest(BaseModel):
    video_id: int
    whisper_mode: str = "local"  # local | openai
    question_mode: str = "standard"  # quick | standard | deep
    chapter_limit: int = 4
    confirmed_paid: bool = False
    run_sync: bool = False


@router.post("/jobs/start")
def start_job(req: StartJobRequest, db: Session = Depends(get_db)):
    if not db.get(Video, req.video_id):
        raise HTTPException(404, "找不到影片")
    job = create_pipeline_job(
        db,
        req.video_id,
        whisper_mode=req.whisper_mode,
        question_mode=req.question_mode,
        confirmed_paid=req.confirmed_paid,
        chapter_limit=req.chapter_limit,
    )
    if job.status != "NEEDS_CONFIRMATION":
        if req.run_sync:
            from ..services.pipeline_service import _run_job
            _run_job(job.id)
            db.refresh(job)
        else:
            start_job_background(job.id)
    return _job_dict(job, db)


@router.post("/jobs/{job_id}/confirm")
def confirm_job(job_id: int, db: Session = Depends(get_db)):
    job = db.get(ProcessingJob, job_id)
    if not job:
        raise HTTPException(404, "找不到任務")
    if job.status != "NEEDS_CONFIRMATION":
        return _job_dict(job, db)
    job.status = "PENDING"
    job.message = "已確認費用，準備開始"
    job.needs_confirmation = None
    db.commit()
    start_job_background(job.id)
    return _job_dict(job, db)


@router.post("/jobs/{job_id}/pause")
def pause_job(job_id: int, db: Session = Depends(get_db)):
    job = db.get(ProcessingJob, job_id)
    if not job:
        raise HTTPException(404, "找不到任務")
    job.requested_action = "pause"
    if job.status == "PENDING":
        job.status = "PAUSED"
    db.commit()
    return _job_dict(job, db)


@router.post("/jobs/{job_id}/resume")
def resume_job(job_id: int, db: Session = Depends(get_db)):
    job = db.get(ProcessingJob, job_id)
    if not job:
        raise HTTPException(404, "找不到任務")
    if job.status == "NEEDS_CONFIRMATION":
        raise HTTPException(409, "此任務需先確認雲端費用")
    job.requested_action = None
    job.status = "PENDING"
    job.message = "已續跑任務"
    db.commit()
    start_job_background(job.id)
    return _job_dict(job, db)


@router.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: int, db: Session = Depends(get_db)):
    job = db.get(ProcessingJob, job_id)
    if not job:
        raise HTTPException(404, "找不到任務")
    job.requested_action = "cancel"
    job.status = "CANCELLED"
    job.message = "已取消"
    db.commit()
    return _job_dict(job, db)


# ---------------------------------------------------------------- Costs
@router.get("/costs/summary")
def costs_summary(db: Session = Depends(get_db)):
    s = get_settings()
    rows = db.query(ApiUsage).order_by(ApiUsage.created_at.desc()).limit(100).all()
    total_usd = float(db.query(func.coalesce(func.sum(ApiUsage.cost_usd), 0.0)).scalar() or 0.0)
    total_in = int(db.query(func.coalesce(func.sum(ApiUsage.input_tokens), 0)).scalar() or 0)
    total_out = int(db.query(func.coalesce(func.sum(ApiUsage.output_tokens), 0)).scalar() or 0)

    by_provider: dict[str, dict] = {}
    by_category: dict[str, dict] = {}
    for r in rows:
        p = by_provider.setdefault(r.provider, {"provider": r.provider, "calls": 0, "usd": 0.0, "tokens": 0})
        p["calls"] += 1
        p["usd"] = round(p["usd"] + float(r.cost_usd or 0), 6)
        p["tokens"] += (r.input_tokens or 0) + (r.output_tokens or 0)

        c = by_category.setdefault(r.category, {"category": r.category, "calls": 0, "usd": 0.0})
        c["calls"] += 1
        c["usd"] = round(c["usd"] + float(r.cost_usd or 0), 6)

    return {
        "total_usd": round(total_usd, 6),
        "total_twd": round(total_usd * s.usd_to_twd, 2),
        "usd_to_twd": s.usd_to_twd,
        "total_input_tokens": total_in,
        "total_output_tokens": total_out,
        "by_provider": list(by_provider.values()),
        "by_category": list(by_category.values()),
        "recent": [
            {
                "id": r.id,
                "provider": r.provider,
                "model": r.model,
                "category": r.category,
                "input_tokens": r.input_tokens,
                "output_tokens": r.output_tokens,
                "audio_seconds": r.audio_seconds,
                "estimated_cost_usd": r.cost_usd,
                "estimated_cost_twd": round(float(r.cost_usd or 0) * s.usd_to_twd, 2),
                "cache_hit": bool((r.cache_hit_tokens or 0) > 0),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows[:30]
        ],
    }


class CostEstimateRequest(BaseModel):
    duration_minutes: float = 235.0
    whisper_mode: str = "local"  # local | openai
    chapters: int = 48
    question_mode: str = "standard"  # quick | standard | deep
    ai_provider: str = "deepseek"  # mock | deepseek


@router.post("/costs/estimate")
def estimate_cost(req: CostEstimateRequest):
    s = get_settings()
    stt_usd = 0.0 if req.whisper_mode == "local" else req.duration_minutes * s.openai_whisper_price_per_minute
    mult = {"quick": 0.6, "standard": 1.0, "deep": 1.7}.get(req.question_mode, 1.0)
    if req.ai_provider == "mock":
        llm_usd = 0.0
    else:
        # Rough estimate: ~2500 input + 1200 output tokens per chapter * mode multiplier
        in_tok = req.chapters * 2500 * mult
        out_tok = req.chapters * 1200 * mult
        llm_usd = (in_tok / 1_000_000) * s.deepseek_price_input_miss + (out_tok / 1_000_000) * s.deepseek_price_output
    total_usd = round(stt_usd + llm_usd, 4)
    return {
        "stt_usd": round(stt_usd, 4),
        "llm_usd": round(llm_usd, 4),
        "total_usd": total_usd,
        "total_twd": round(total_usd * s.usd_to_twd, 1),
        "usd_to_twd": s.usd_to_twd,
    }
