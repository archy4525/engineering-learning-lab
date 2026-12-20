"""Phase 5, 6, 7 & 8 routes: knowledge map, question bank, quest map, mini-games & simulator verifier."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db, utcnow
from ..models import (
    Chapter,
    Concept,
    ConceptRelationship,
    Course,
    Formula,
    GameSession,
    GameTask,
    GameTemplate,
    LearningProgress,
    MaterialSection,
    Question,
    QuestionAttempt,
    QuestionOption,
    User,
    Video,
)
from ..services.chapter_service import format_timestamp
from ..services.formula_verifier import list_verifiers, verify_formula
from ..services.pipeline_service import (
    ALL_14_QUESTION_TYPES,
    analyze_chapter,
    ensure_base_catalog,
    generate_chapter_questions,
    record_question_attempt,
)

router = APIRouter(tags=["learning"])


def _get_user(db: Session) -> User:
    u = db.query(User).first()
    if not u:
        u = User(name="學習者")
        db.add(u)
        db.commit()
        db.refresh(u)
    return u


# ---------------------------------------------------------------- Knowledge Map
@router.get("/knowledge")
def get_knowledge_map(course_id: int | None = None, db: Session = Depends(get_db)):
    user = _get_user(db)
    q = db.query(Concept)
    if course_id is not None:
        q = q.filter(Concept.course_id == course_id)
    concepts = q.order_by(Concept.id).all()
    c_ids = [c.id for c in concepts]

    formulas = db.query(Formula).filter(Formula.concept_id.in_(c_ids)).all() if c_ids else []
    by_concept_f: dict[int, list[dict]] = {}
    for f in formulas:
        by_concept_f.setdefault(f.concept_id, []).append(
            {"id": f.id, "latex": f.latex, "variables": f.variables, "conditions": f.conditions, "verifier_key": f.verifier_key}
        )

    progs = (
        db.query(LearningProgress)
        .filter(LearningProgress.user_id == user.id, LearningProgress.concept_id.in_(c_ids))
        .all()
        if c_ids
        else []
    )
    prog_map = {p.concept_id: p for p in progs}

    rels = (
        db.query(ConceptRelationship)
        .filter(ConceptRelationship.from_concept_id.in_(c_ids), ConceptRelationship.to_concept_id.in_(c_ids))
        .all()
        if c_ids
        else []
    )
    ch_map = {c.id: c for c in db.query(Chapter).all()}

    return {
        "concepts": [
            {
                "id": c.id,
                "concept_code": c.concept_code,
                "course_id": c.course_id,
                "chapter_id": c.chapter_id,
                "chapter_code": ch_map[c.chapter_id].chapter_code if c.chapter_id in ch_map else None,
                "chapter_title": ch_map[c.chapter_id].title if c.chapter_id in ch_map else None,
                "title_zh": c.title_zh,
                "title_en": c.title_en,
                "definition": c.definition,
                "physical_meaning": c.physical_meaning,
                "units": c.units,
                "prerequisites": c.prerequisites or [],
                "misconceptions": c.misconceptions or [],
                "applications": c.applications or [],
                "difficulty": c.difficulty,
                "source_type": c.source_type,
                "source_start": c.source_start,
                "confidence": c.confidence,
                "formulas": by_concept_f.get(c.id, []),
                "mastery": prog_map[c.id].mastery if c.id in prog_map else 0.0,
                "status": prog_map[c.id].status if c.id in prog_map else "UNSEEN",
            }
            for c in concepts
        ],
        "edges": [
            {"from": r.from_concept_id, "to": r.to_concept_id, "relation": r.relation}
            for r in rels
        ],
    }


@router.post("/chapters/{chapter_id}/analyze")
def trigger_chapter_analysis(chapter_id: int, provider_mode: str | None = None, db: Session = Depends(get_db)):
    try:
        return analyze_chapter(db, chapter_id, provider_mode=provider_mode)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


# ---------------------------------------------------------------- Question Bank (14 types)
def _serialize_question(q: Question, opts: list[QuestionOption], ch_map: dict[int, Chapter], vid_map: dict[int, Video]) -> dict[str, Any]:
    ch = ch_map.get(q.chapter_id) if q.chapter_id else None
    vid = vid_map.get(ch.video_id) if ch and ch.video_id in vid_map else None
    jump_url = None
    if vid and vid.youtube_id:
        t = max(0, int((q.source_start or (ch.start_sec if ch else 0)) - 5))
        jump_url = f"https://www.youtube.com/watch?v={vid.youtube_id}&t={t}s"
    return {
        "id": q.id,
        "question_code": q.question_code,
        "course_id": q.course_id,
        "chapter_id": q.chapter_id,
        "chapter_code": ch.chapter_code if ch else None,
        "chapter_title": ch.title if ch else None,
        "question_type": q.question_type,
        "difficulty": q.difficulty,
        "category": q.category,
        "question": q.question,
        "options": [{"label": o.label, "text": o.text} for o in opts],
        "correct_answer": q.correct_answer,
        "explanation": q.explanation,
        "formula": q.formula,
        "calculation_steps": q.calculation_steps or [],
        "hint_1": q.hint_1,
        "hint_2": q.hint_2,
        "payload": q.payload or {},
        "validation_status": q.validation_status,
        "validation_report": q.validation_report,
        "is_favorite": q.is_favorite,
        "user_flagged": q.flagged_wrong,
        "tags": q.tags or [],
        "source_type": q.source_type,
        "source_time_label": format_timestamp(q.source_start) if q.source_start is not None else None,
        "jump_url": jump_url,
    }


@router.get("/questions")
def list_questions(
    course_id: int | None = None,
    chapter_id: int | None = None,
    question_type: str | None = None,
    difficulty: int | None = None,
    favorite_only: bool = False,
    status: str | None = None,
    search: str | None = None,
    db: Session = Depends(get_db),
):
    query = db.query(Question)
    if course_id is not None:
        query = query.filter(Question.course_id == course_id)
    if chapter_id is not None:
        query = query.filter(Question.chapter_id == chapter_id)
    if question_type:
        query = query.filter(Question.question_type == question_type)
    if difficulty is not None:
        query = query.filter(Question.difficulty == difficulty)
    if favorite_only:
        query = query.filter(Question.is_favorite.is_(True))
    if status:
        query = query.filter(Question.validation_status == status)
    rows = query.order_by(Question.id).all()
    if search:
        sl = search.lower()
        rows = [r for r in rows if sl in r.question.lower() or sl in (r.explanation or "").lower()]

    q_ids = [r.id for r in rows]
    opts_all = (
        db.query(QuestionOption).filter(QuestionOption.question_id.in_(q_ids)).order_by(QuestionOption.order_index).all()
        if q_ids
        else []
    )
    opts_map: dict[int, list[QuestionOption]] = {}
    for o in opts_all:
        opts_map.setdefault(o.question_id, []).append(o)
    ch_map = {c.id: c for c in db.query(Chapter).all()}
    vid_map = {v.id: v for v in db.query(Video).all()}

    return {
        "question_types": ALL_14_QUESTION_TYPES,
        "total": len(rows),
        "questions": [_serialize_question(r, opts_map.get(r.id, []), ch_map, vid_map) for r in rows],
    }


class GenerateQuestionsRequest(BaseModel):
    chapter_id: int
    mode: str = "standard"  # quick | standard | deep
    provider_mode: str | None = None


@router.post("/questions/generate")
def api_generate_questions(req: GenerateQuestionsRequest, db: Session = Depends(get_db)):
    try:
        return generate_chapter_questions(db, req.chapter_id, mode=req.mode, provider_mode=req.provider_mode)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


class AttemptRequest(BaseModel):
    user_answer: str
    seconds_spent: float = 0.0
    used_hint: bool = False
    mode: str = "practice"


@router.post("/questions/{question_id}/attempt")
def attempt_question(question_id: int, req: AttemptRequest, db: Session = Depends(get_db)):
    q = db.get(Question, question_id)
    if not q:
        raise HTTPException(404, "找不到題目")
    user = _get_user(db)
    return record_question_attempt(
        db,
        user,
        q,
        req.user_answer,
        seconds_spent=req.seconds_spent,
        used_hint=req.used_hint,
        mode=req.mode,
    )


@router.post("/questions/{question_id}/favorite")
def toggle_favorite(question_id: int, db: Session = Depends(get_db)):
    q = db.get(Question, question_id)
    if not q:
        raise HTTPException(404, "找不到題目")
    q.is_favorite = not bool(q.is_favorite)
    db.commit()
    return {"id": q.id, "is_favorite": q.is_favorite}


class FlagRequest(BaseModel):
    reason: str = "題意或答案有疑問"


@router.post("/questions/{question_id}/flag")
def flag_question(question_id: int, req: FlagRequest, db: Session = Depends(get_db)):
    q = db.get(Question, question_id)
    if not q:
        raise HTTPException(404, "找不到題目")
    q.flagged_wrong = True
    q.validation_status = "NEEDS_REVIEW"
    rep = dict(q.validation_report or {})
    rep["flag_reason"] = req.reason
    q.validation_report = rep
    db.commit()
    return {"id": q.id, "user_flagged": True, "validation_status": q.validation_status}


# ---------------------------------------------------------------- Quest Map (48 chapters) & Mini-Games
@router.get("/quest/map")
def get_quest_map(course_id: int | None = None, db: Session = Depends(get_db)):
    user = _get_user(db)
    if course_id is None:
        course = db.query(Course).order_by(Course.id).first()
    else:
        course = db.get(Course, course_id)
    if not course:
        return {"course": None, "sections": [], "summary": {"total": 0, "completed": 0, "xp": user.xp, "level": user.level}}

    vids = db.query(Video).filter(Video.course_id == course.id).all()
    vid_ids = [v.id for v in vids]
    vid_map = {v.id: v for v in vids}
    chapters = (
        db.query(Chapter)
        .filter(Chapter.video_id.in_(vid_ids), Chapter.is_teaching.is_(True))
        .order_by(Chapter.order_index)
        .all()
        if vid_ids
        else []
    )

    q_counts: dict[int, int] = {}
    for q in db.query(Question).filter(Question.course_id == course.id).all():
        if q.chapter_id:
            q_counts[q.chapter_id] = q_counts.get(q.chapter_id, 0) + 1

    ok_by_ch: dict[int, set[int]] = {}
    for a in db.query(QuestionAttempt).filter(QuestionAttempt.user_id == user.id, QuestionAttempt.is_correct.is_(True)).all():
        if a.chapter_id:
            ok_by_ch.setdefault(a.chapter_id, set()).add(a.question_id)

    # Link textbook sections/documents when matched by chapter title
    mat_secs = db.query(MaterialSection).all()
    mat_by_title = {m.video_chapter_title: m for m in mat_secs if m.video_chapter_title}

    sections_order: list[str] = []
    grouped: dict[str, list[dict]] = {}
    completed = 0
    for idx, ch in enumerate(chapters):
        sec_name = ch.section or "核心單元"
        if sec_name not in grouped:
            sections_order.append(sec_name)
            grouped[sec_name] = []
        total_q = q_counts.get(ch.id, 0)
        done_q = len(ok_by_ch.get(ch.id, set()))
        is_done = total_q > 0 and done_q >= total_q
        if is_done:
            completed += 1
        stars = 3 if is_done else (2 if done_q >= max(1, total_q // 2) else (1 if done_q > 0 else 0))
        mat = mat_by_title.get(ch.title)
        vid = vid_map.get(ch.video_id)
        t = max(0, int(ch.start_sec - 5))
        grouped[sec_name].append({
            "chapter_id": ch.id,
            "chapter_code": ch.chapter_code,
            "order_index": idx + 1,
            "title": ch.title,
            "section": sec_name,
            "start_label": format_timestamp(ch.start_sec),
            "jump_url": f"https://www.youtube.com/watch?v={vid.youtube_id}&t={t}s" if (vid and vid.youtube_id) else None,
            "question_count": total_q,
            "solved_count": done_q,
            "stars": stars,
            "is_boss": ((idx + 1) % 8 == 0) or (idx + 1 == len(chapters)),
            "material_doc_id": mat.material_id if mat else None,
            "material_section_code": mat.code if mat else None,
        })

    return {
        "course": {"id": course.id, "title": course.title},
        "summary": {
            "total": len(chapters),
            "completed": completed,
            "xp": user.xp,
            "level": user.level,
            "streak_days": user.streak_days,
        },
        "sections": [{"name": name, "nodes": grouped[name]} for name in sections_order],
    }


@router.get("/games/catalog")
def get_games_catalog(db: Session = Depends(get_db)):
    ensure_base_catalog(db)
    tpls = db.query(GameTemplate).all()
    tasks = db.query(GameTask).order_by(GameTask.id).all()
    return {
        "templates": [
            {"key": t.key, "name_zh": t.name_zh, "category": t.category, "description": t.description}
            for t in tpls
        ],
        "tasks": [
            {
                "id": tk.id,
                "task_code": tk.task_code,
                "template_key": tk.template_key,
                "course_id": tk.course_id,
                "chapter_id": tk.chapter_id,
                "title": tk.title,
                "difficulty": tk.difficulty,
                "xp_reward": tk.xp_reward,
                "payload": tk.payload,
                "validation_status": tk.validation_status,
            }
            for tk in tasks
        ],
    }


class GameSessionCompleteRequest(BaseModel):
    task_id: int
    score: int
    max_score: int
    passed: bool
    seconds_spent: float = 0.0


@router.post("/games/sessions")
def complete_game_session(req: GameSessionCompleteRequest, db: Session = Depends(get_db)):
    task = db.get(GameTask, req.task_id)
    if not task:
        raise HTTPException(404, "找不到遊戲關卡")
    user = _get_user(db)
    prev_pass = (
        db.query(GameSession)
        .filter(GameSession.user_id == user.id, GameSession.task_id == task.id, GameSession.completed.is_(True))
        .count()
    )
    xp_earned = task.xp_reward if (req.passed and prev_pass == 0) else 0
    sess = GameSession(
        user_id=user.id,
        game_key=task.task_code,
        task_id=task.id,
        score=float(req.score),
        stars=3 if req.passed and req.score >= req.max_score else (2 if req.passed else 0),
        xp_earned=xp_earned,
        completed=req.passed,
        seconds_spent=req.seconds_spent,
        detail={"max_score": req.max_score},
        status="DONE",
    )
    db.add(sess)
    if xp_earned:
        user.xp += xp_earned
        user.level = 1 + user.xp // 300
    user.total_study_seconds += int(max(0, req.seconds_spent))
    db.commit()
    return {"session_id": sess.id, "xp_earned": xp_earned, "total_xp": user.xp, "level": user.level}


# ---------------------------------------------------------------- Simulator SymPy Verification
class SimulatorVerifyRequest(BaseModel):
    verifier_key: str
    params: dict[str, Any]
    claimed: float | None = None
    tolerance: float = 0.01


@router.get("/simulators/verifiers")
def api_list_verifiers():
    return {"verifiers": list_verifiers()}


@router.post("/simulators/verify")
def api_verify_simulator(req: SimulatorVerifyRequest):
    return verify_formula(req.verifier_key, req.params, claimed=req.claimed, rel_tol=req.tolerance)
