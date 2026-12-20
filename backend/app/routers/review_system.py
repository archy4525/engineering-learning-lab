"""Phase 9 & 10 routes: mistake book, 1/3/7/14/30d spaced repetition, stats, settings, demo seed & backup."""
from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db, utcnow
from ..models import (
    Achievement,
    Chapter,
    Concept,
    Course,
    GameSession,
    LearningProgress,
    Question,
    QuestionAttempt,
    QuestionOption,
    ReviewSchedule,
    Setting,
    User,
    UserAchievement,
)
from ..services.pipeline_service import (
    SPACED_INTERVALS,
    create_preset_course,
    ensure_base_catalog,
    record_question_attempt,
)

router = APIRouter(tags=["review-system"])


def _get_user(db: Session) -> User:
    u = db.query(User).first()
    if not u:
        u = User(name="學習者")
        db.add(u)
        db.commit()
        db.refresh(u)
    return u


def _question_brief(q: Question, db: Session) -> dict[str, Any]:
    opts = (
        db.query(QuestionOption)
        .filter(QuestionOption.question_id == q.id)
        .order_by(QuestionOption.order_index)
        .all()
    )
    ch = db.get(Chapter, q.chapter_id) if q.chapter_id else None
    return {
        "id": q.id,
        "question_code": q.question_code,
        "chapter_code": ch.chapter_code if ch else None,
        "chapter_title": ch.title if ch else None,
        "question_type": q.question_type,
        "difficulty": q.difficulty,
        "question": q.question,
        "options": [{"label": o.label, "text": o.text} for o in opts],
        "correct_answer": q.correct_answer,
        "explanation": q.explanation,
        "formula": q.formula,
        "hint_1": q.hint_1,
        "payload": q.payload or {},
    }


# ---------------------------------------------------------------- Mistake Book & Spaced Repetition
@router.get("/mistakes")
def list_mistakes(db: Session = Depends(get_db)):
    user = _get_user(db)
    rows = (
        db.query(ReviewSchedule)
        .filter(ReviewSchedule.user_id == user.id, ReviewSchedule.in_mistake_book.is_(True))
        .order_by(ReviewSchedule.updated_at.desc())
        .all()
    )
    items = []
    for r in rows:
        q = db.get(Question, r.question_id)
        if not q:
            continue
        items.append({
            "schedule_id": r.id,
            "question_id": q.id,
            "wrong_count": r.wrong_count,
            "correct_streak": r.correct_streak,
            "stage": r.stage,
            "interval_days": r.interval_days,
            "due_at": r.due_at.isoformat() if r.due_at else None,
            "question": _question_brief(q, db),
        })
    return {"total": len(items), "mistakes": items}


@router.post("/mistakes/{question_id}/resolve")
def resolve_mistake(question_id: int, db: Session = Depends(get_db)):
    user = _get_user(db)
    row = (
        db.query(ReviewSchedule)
        .filter(ReviewSchedule.user_id == user.id, ReviewSchedule.question_id == question_id)
        .first()
    )
    if not row:
        raise HTTPException(404, "找不到錯題紀錄")
    row.in_mistake_book = False
    db.commit()
    return {"question_id": question_id, "in_mistake_book": False}


@router.get("/review/due")
def list_due_reviews(include_upcoming: bool = True, db: Session = Depends(get_db)):
    user = _get_user(db)
    now_naive = utcnow().replace(tzinfo=None)
    rows = db.query(ReviewSchedule).filter(ReviewSchedule.user_id == user.id).order_by(ReviewSchedule.due_at).all()
    due = []
    upcoming = []
    for r in rows:
        q = db.get(Question, r.question_id)
        if not q:
            continue
        is_due = (r.due_at.replace(tzinfo=None) <= now_naive) if r.due_at else True
        item = {
            "schedule_id": r.id,
            "question_id": q.id,
            "stage": r.stage,
            "interval_days": r.interval_days,
            "intervals": SPACED_INTERVALS,
            "due_at": r.due_at.isoformat() if r.due_at else None,
            "is_due": is_due,
            "in_mistake_book": r.in_mistake_book,
            "wrong_count": r.wrong_count,
            "correct_streak": r.correct_streak,
            "question": _question_brief(q, db),
        }
        if item["is_due"]:
            due.append(item)
        elif include_upcoming:
            upcoming.append(item)
    return {"intervals": SPACED_INTERVALS, "due_count": len(due), "due": due, "upcoming": upcoming[:20]}


class ReviewSubmitRequest(BaseModel):
    user_answer: str
    seconds_spent: float = 0.0


@router.post("/review/{question_id}/submit")
def submit_review(question_id: int, req: ReviewSubmitRequest, db: Session = Depends(get_db)):
    q = db.get(Question, question_id)
    if not q:
        raise HTTPException(404, "找不到題目")
    user = _get_user(db)
    return record_question_attempt(db, user, q, req.user_answer, seconds_spent=req.seconds_spent, mode="review")


# ---------------------------------------------------------------- Learning Stats & Achievements
@router.get("/stats")
def get_stats(db: Session = Depends(get_db)):
    ensure_base_catalog(db)
    user = _get_user(db)
    attempts = db.query(QuestionAttempt).filter(QuestionAttempt.user_id == user.id).all()
    total_att = len(attempts)
    total_ok = sum(1 for a in attempts if a.is_correct)
    accuracy = round((total_ok / total_att) * 100, 1) if total_att else 0.0

    # Breakdown by question type
    q_map = {q.id: q for q in db.query(Question).all()}
    by_type: dict[str, dict] = {}
    for a in attempts:
        qt = q_map[a.question_id].question_type if a.question_id in q_map else "unknown"
        d = by_type.setdefault(qt, {"type": qt, "attempts": 0, "correct": 0})
        d["attempts"] += 1
        if a.is_correct:
            d["correct"] += 1
    for d in by_type.values():
        d["accuracy"] = round(d["correct"] / d["attempts"] * 100, 1)

    # Concept mastery summary
    progs = db.query(LearningProgress).filter(LearningProgress.user_id == user.id).all()
    c_map = {c.id: c for c in db.query(Concept).all()}
    mastery_items = [
        {
            "concept_id": p.concept_id,
            "title": c_map[p.concept_id].title_zh if p.concept_id in c_map else f"#{p.concept_id}",
            "mastery": round(p.mastery * 100, 1),
            "attempts": p.attempts,
            "status": p.status,
        }
        for p in progs
    ]

    # Achievements
    unlocked_map = {
        ua.achievement_id: ua.created_at.isoformat() if ua.created_at else None
        for ua in db.query(UserAchievement).filter(UserAchievement.user_id == user.id).all()
    }
    achievements = [
        {
            "key": a.key,
            "name_zh": a.name_zh,
            "description": a.description,
            "icon": a.icon,
            "unlocked": a.id in unlocked_map,
            "unlocked_at": unlocked_map.get(a.id),
        }
        for a in db.query(Achievement).all()
    ]

    mistakes_count = (
        db.query(ReviewSchedule)
        .filter(ReviewSchedule.user_id == user.id, ReviewSchedule.in_mistake_book.is_(True))
        .count()
    )
    due_count = (
        db.query(ReviewSchedule)
        .filter(ReviewSchedule.user_id == user.id, ReviewSchedule.due_at <= utcnow())
        .count()
    )
    game_passes = (
        db.query(GameSession)
        .filter(GameSession.user_id == user.id, GameSession.completed.is_(True))
        .count()
    )

    return {
        "user": {
            "name": user.name,
            "xp": user.xp,
            "level": user.level,
            "next_level_xp": user.level * 300,
            "streak_days": user.streak_days,
            "total_study_minutes": round((user.total_study_seconds or 0) / 60.0, 1),
        },
        "overview": {
            "total_attempts": total_att,
            "total_correct": total_ok,
            "accuracy": accuracy,
            "mistakes_count": mistakes_count,
            "due_reviews": due_count,
            "game_passes": game_passes,
            "courses_count": db.query(Course).count(),
            "concepts_count": db.query(Concept).count(),
            "questions_count": db.query(Question).count(),
        },
        "by_type": list(by_type.values()),
        "mastery": mastery_items,
        "achievements": achievements,
    }


# ---------------------------------------------------------------- Settings, Demo Seed & Backup/Restore
DEFAULT_USER_SETTINGS = {
    "ai_provider_mode": "auto",  # auto | mock | deepseek
    "whisper_mode": "local",  # local | openai
    "default_question_mode": "standard",  # quick | standard | deep
    "convert_simplified": True,
    "usd_to_twd": 32.5,
}


def _read_settings(db: Session) -> dict[str, Any]:
    out = dict(DEFAULT_USER_SETTINGS)
    for row in db.query(Setting).all():
        out[row.key] = row.value
    return out


@router.get("/settings")
def get_app_settings(db: Session = Depends(get_db)):
    """Return non-secret settings and boolean key-presence indicators (NEVER exposes raw API keys)."""
    s = get_settings()
    user = _get_user(db)
    return {
        "user_name": user.name,
        "preferences": _read_settings(db),
        "environment": {
            "bind_host": s.backend_host,
            "port": s.backend_port,
            "deepseek_configured": s.deepseek_configured,
            "openai_configured": s.openai_configured,
            "gemini_configured": bool(s.gemini_api_key.strip()),
            "whisper_local_model": s.whisper_local_model,
            "whisper_device": s.whisper_device,
        },
    }


class UpdateSettingsRequest(BaseModel):
    user_name: str | None = None
    preferences: dict[str, Any] | None = None


@router.put("/settings")
def update_app_settings(req: UpdateSettingsRequest, db: Session = Depends(get_db)):
    user = _get_user(db)
    if req.user_name:
        user.name = req.user_name.strip()[:60]
    if req.preferences:
        allowed_keys = set(DEFAULT_USER_SETTINGS.keys())
        for k, v in req.preferences.items():
            if k not in allowed_keys:
                continue
            row = db.get(Setting, k)
            if row:
                row.value = v
            else:
                db.add(Setting(key=k, value=v))
    db.commit()
    return get_app_settings(db)


@router.post("/demo/seed")
def seed_demo_data(db: Session = Depends(get_db)):
    """One-click zero-cost demo data generator (preset 48-chapter course + concepts + 14-type questions + games)."""
    res = create_preset_course(db, with_demo_content=True)
    return {"ok": True, **res}


@router.get("/backup/export")
def export_backup(db: Session = Depends(get_db)):
    """Export user progress, preferences, courses metadata & review schedules as portable JSON (no secrets!)."""
    user = _get_user(db)
    schedules = db.query(ReviewSchedule).filter(ReviewSchedule.user_id == user.id).all()
    progress = db.query(LearningProgress).filter(LearningProgress.user_id == user.id).all()
    payload = {
        "schema_version": 1,
        "exported_at": utcnow().isoformat(),
        "user": {
            "name": user.name,
            "xp": user.xp,
            "level": user.level,
            "streak_days": user.streak_days,
            "total_study_seconds": user.total_study_seconds,
        },
        "preferences": _read_settings(db),
        "review_schedules": [
            {
                "question_id": r.question_id,
                "stage": r.stage,
                "interval_days": r.interval_days,
                "in_mistake_book": r.in_mistake_book,
                "wrong_count": r.wrong_count,
                "correct_streak": r.correct_streak,
            }
            for r in schedules
        ],
        "learning_progress": [
            {
                "concept_id": p.concept_id,
                "mastery": p.mastery,
                "attempts": p.attempts,
                "correct": p.correct,
                "status": p.status,
            }
            for p in progress
        ],
    }
    return JSONResponse(content=payload)


class BackupRestoreRequest(BaseModel):
    schema_version: int = 1
    user: dict[str, Any] | None = None
    preferences: dict[str, Any] | None = None


@router.post("/backup/restore")
def restore_backup(req: BackupRestoreRequest, db: Session = Depends(get_db)):
    if req.schema_version != 1:
        raise HTTPException(400, "不支援的備份檔版本")
    user = _get_user(db)
    if req.user:
        if "name" in req.user:
            user.name = str(req.user["name"])[:60]
        if "xp" in req.user:
            user.xp = max(0, int(req.user["xp"]))
            user.level = 1 + user.xp // 300
        if "streak_days" in req.user:
            user.streak_days = max(0, int(req.user["streak_days"]))
        if "total_study_seconds" in req.user:
            user.total_study_seconds = max(0, int(req.user["total_study_seconds"]))
    if req.preferences:
        allowed = set(DEFAULT_USER_SETTINGS.keys())
        for k, v in req.preferences.items():
            if k not in allowed:
                continue
            row = db.get(Setting, k)
            if row:
                row.value = v
            else:
                db.add(Setting(key=k, value=v))
    db.commit()
    return {"restored": True, "user": {"name": user.name, "xp": user.xp, "level": user.level}}
