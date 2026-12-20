"""Game sessions, XP and level progress for the single local learner."""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import Integer, cast, func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import GameSession, User

router = APIRouter(tags=["progress"])

LEVEL_XP = 300  # XP per learner level


def current_user(db: Session) -> User:
    u = db.scalar(select(User).order_by(User.id))
    if not u:
        u = User(name="學習者")
        db.add(u)
        db.commit()
    return u


def _touch_streak(u: User) -> None:
    today = date.today()
    last = date.fromisoformat(u.last_active_date) if u.last_active_date else None
    if last == today:
        return
    u.streak_days = u.streak_days + 1 if last == today - timedelta(days=1) else 1
    u.last_active_date = today.isoformat()


class SessionIn(BaseModel):
    game_key: str = Field(min_length=1, max_length=80)
    completed: bool
    stars: int = Field(ge=0, le=3)
    xp: int = Field(ge=0, le=1000)
    seconds_spent: float = Field(ge=0, le=86400)
    hints_used: int = Field(ge=0, le=10)
    detail: dict[str, Any] = Field(default_factory=dict)


@router.post("/game-sessions")
def record_session(body: SessionIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    u = current_user(db)
    best = db.scalar(select(func.max(GameSession.stars)).where(GameSession.user_id == u.id, GameSession.game_key == body.game_key,
                                                              GameSession.completed.is_(True))) or 0
    # XP only for improving on the previous best, so replays cannot farm XP
    xp = body.xp if body.completed and body.stars > best else 0
    db.add(GameSession(user_id=u.id, game_key=body.game_key, completed=body.completed, stars=body.stars, xp_earned=xp,
                       score=body.stars, seconds_spent=body.seconds_spent, hints_used=body.hints_used, detail=body.detail))
    u.xp += xp
    u.level = 1 + u.xp // LEVEL_XP
    u.total_study_seconds += int(body.seconds_spent)
    _touch_streak(u)
    db.commit()
    return {"xp_earned": xp, "user": _user_out(u)}


def _user_out(u: User) -> dict[str, Any]:
    return {"name": u.name, "xp": u.xp, "level": u.level, "level_progress": (u.xp % LEVEL_XP) / LEVEL_XP,
            "streak_days": u.streak_days, "total_study_seconds": u.total_study_seconds}


@router.get("/progress")
def progress(db: Session = Depends(get_db)) -> dict[str, Any]:
    u = current_user(db)
    rows = db.execute(select(GameSession.game_key, func.max(GameSession.stars), func.count(), func.max(cast(GameSession.completed, Integer)))
                      .where(GameSession.user_id == u.id).group_by(GameSession.game_key)).all()
    return {"user": _user_out(u),
            "games": {k: {"best_stars": s or 0, "attempts": n, "completed": bool(c)} for k, s, n, c in rows}}
