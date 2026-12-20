"""Course/video pipeline, demo seeding, question validation & spaced-repetition logic."""
from __future__ import annotations

import logging
import math
import subprocess
import threading
from datetime import timedelta
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import SessionLocal, utcnow
from ..models import (
    Achievement,
    Chapter,
    Concept,
    ConceptRelationship,
    Course,
    Formula,
    GameTask,
    GameTemplate,
    LearningProgress,
    MaterialSection,
    ProcessingJob,
    ProcessingStep,
    Question,
    QuestionAttempt,
    QuestionConcept,
    QuestionOption,
    QuestionSource,
    ReviewSchedule,
    TranscriptSegment,
    User,
    UserAchievement,
    Video,
)
from ..providers.ai_provider import (
    BlindValidateResponse,
    ConceptExtractResponse,
    QuestionGenerateResponse,
    TranscriptCleanResponse,
    get_ai_provider,
)
from .chapter_service import assign_segments, load_preset
from .formula_verifier import verify_formula

log = logging.getLogger(__name__)

SPACED_INTERVALS = [1, 3, 7, 14, 30]

ALL_14_QUESTION_TYPES = [
    "single_choice",
    "multiple_choice",
    "true_false",
    "fill_blank",
    "calculation",
    "numeric_input",
    "matching",
    "ordering",
    "formula_assembly",
    "scenario_judgment",
    "error_spotting",
    "short_answer",
    "concept_compare",
    "circuit_analysis",
]

DEFAULT_GAME_TEMPLATES = [
    ("term_match", "術語與單位配對", "matching", "將電學名詞、符號與 SI 單位或英文術語快速配對。"),
    ("formula_puzzle", "公式拼圖", "formula", "把公式符號拖曳組合成正確的電學定律公式。"),
    ("numeric_sprint", "電學數值快算挑戰", "numeric", "限時計算歐姆定律、串並聯、分壓、RC 時間常數與 RMS。"),
    ("scenario_lab", "工程情境判斷", "scenario", "根據真實量測異常與電路情境選出正確診斷。"),
    ("chapter_boss", "章節 Boss 挑戰", "boss", "連續答對多題混合挑戰，解鎖章節徽章與高倍 XP。"),
]

DEFAULT_ACHIEVEMENTS = [
    ("first_question", "初試啼聲", "完成第 1 題題庫練習", "sparkles", {"attempts": 1}),
    ("ten_correct", "電學新秀", "累計答對 10 題", "award", {"correct": 10}),
    ("circuit_builder", "接線高手", "完成至少 5 個電路實驗室關卡", "cpu", {"levels": 5}),
    ("streak_3", "持之以恆", "連續學習 3 天", "flame", {"streak": 3}),
    ("mistake_crusher", "錯題終結者", "在間隔複習中答對並消除錯題", "shield", {"review_cleared": 1}),
]


def ensure_base_catalog(db: Session) -> None:
    """Seed game templates and achievements idempotently."""
    for key, name_zh, cat, desc in DEFAULT_GAME_TEMPLATES:
        if not db.query(GameTemplate).filter(GameTemplate.key == key).first():
            db.add(GameTemplate(key=key, name_zh=name_zh, category=cat, description=desc))
    for key, name_zh, desc, icon, rule in DEFAULT_ACHIEVEMENTS:
        if not db.query(Achievement).filter(Achievement.key == key).first():
            db.add(Achievement(key=key, name_zh=name_zh, description=desc, icon=icon, rule=rule))
    db.commit()


def create_preset_course(db: Session, *, with_demo_content: bool = True) -> dict[str, Any]:
    """Create (or reuse) the preset electrical engineering course (video zhL1567ebgo, 48 chapters + open/end)."""
    ensure_base_catalog(db)
    preset = load_preset("electrical_engineering")
    yt_id = preset["youtube_id"]
    existing = db.query(Video).filter(Video.youtube_id == yt_id).first()
    if existing:
        course = db.get(Course, existing.course_id)
        if with_demo_content and db.query(Question).filter(Question.course_id == existing.course_id).count() == 0:
            _seed_demo_analysis_and_questions(db, course, existing)
        return {"course_id": existing.course_id, "video_id": existing.id, "chapters": len(existing.chapters), "created": False}

    course = Course(
        title=preset["title"],
        domain=preset.get("domain", "electrical_engineering"),
        description="預設電機工程長影片課程（03:55:18，48 個教學章節＋開場與結尾），結構資料可與本機三本講義對照學習。",
        is_demo=with_demo_content,
        vocabulary=["歐姆定律", "KCL", "KVL", "串聯", "並聯", "戴維寧", "諾頓", "RC 暫態", "RMS", "MOSFET", "BJT", "Maxwell"],
    )
    db.add(course)
    db.flush()

    video = Video(
        course_id=course.id,
        source_type="youtube",
        source_url=preset.get("youtube_url") or f"https://www.youtube.com/watch?v={yt_id}",
        youtube_id=yt_id,
        title=preset["title"],
        duration=14118.0,  # 03:55:18
        status="READY",
        metadata_json={"preset": "electrical_engineering", "video_end": preset.get("video_end") or preset.get("duration")},
    )
    db.add(video)
    db.flush()

    for ch in preset["chapters"]:
        db.add(
            Chapter(
                video_id=video.id,
                chapter_code=ch["code"],
                order_index=ch["order"],
                title=ch["title"],
                section=ch.get("section"),
                start_sec=ch["start_sec"],
                end_sec=ch["end_sec"],
                source="user",
                is_teaching=ch["teaching"],
                status="READY",
            )
        )
    db.commit()
    db.refresh(video)

    if with_demo_content:
        _seed_demo_analysis_and_questions(db, course, video)
    return {"course_id": course.id, "video_id": video.id, "chapters": len(video.chapters), "created": True}


def _seed_demo_analysis_and_questions(db: Session, course: Course, video: Video) -> None:
    """Populate demo transcript segments, concepts, questions & game tasks using MockAIProvider ($0)."""
    chapters = db.query(Chapter).filter(Chapter.video_id == video.id).order_by(Chapter.order_index).all()
    by_code = {c.chapter_code: c for c in chapters}

    sample_texts = {
        "CH-001": [
            (81, 120, "電壓是兩點之間的電位差，單位是伏特 V；電流是每秒通過截面的電荷量，單位是安培 A。"),
            (120, 175, "歐姆定律 V = I × R 描述線性電阻上電壓與電流成正比；例如 12 V 接 4 Ω 電阻，電流為 3 A。"),
            (175, 240, "電功率 P = V × I = I²R = V²/R，計算電阻發熱與元件瓦數選型時非常重要。"),
        ],
        "CH-002": [
            (283, 340, "電阻串聯時等效電阻直接相加，例如 20 Ω 與 30 Ω 串聯為 50 Ω；流過每顆電阻的電流相同。"),
            (340, 410, "電阻並聯時 1/Req = 1/R1 + 1/R2，兩顆 10 Ω 並聯等於 5 Ω，總電阻一定比單顆更小。"),
            (410, 470, "無負載分壓定律 Vout = Vin × R2/(R1+R2)；12 V 經兩顆 100 Ω 分壓可得 6 V。"),
        ],
        "CH-003": [
            (478, 520, "克希荷夫電流定律 KCL：流入任一節點的電流總和等於流出的電流總和。"),
            (520, 558, "克希荷夫電壓定律 KVL：繞任意封閉迴路一圈，電壓升等於電壓降的總和。"),
        ],
        "CH-010": [
            (1630, 1690, "RC 充電暫態的時間常數 τ = R × C；R = 1000 Ω、C = 100 μF 時 τ = 0.1 秒。"),
            (1690, 1760, "充電經過一個時間常數 t = τ 時，電容電壓達到電源電壓的 1 - e⁻¹ ≈ 63.2%。"),
        ],
        "CH-012": [
            (1924, 1990, "交流正弦波的有效值（均方根 RMS）為 Vrms = Vpeak / √2；峰值 10 V 對應 7.071 V RMS。"),
        ],
    }

    seg_idx = db.query(TranscriptSegment).filter(TranscriptSegment.video_id == video.id).count()
    for code, rows in sample_texts.items():
        ch = by_code.get(code)
        if not ch:
            continue
        for st, ed, txt in rows:
            db.add(
                TranscriptSegment(
                    video_id=video.id,
                    chapter_id=ch.id,
                    seg_index=seg_idx,
                    start_sec=float(st),
                    end_sec=float(ed),
                    text_raw=txt,
                    text_clean=txt,
                    source="demo",
                    language="zh-TW",
                    status="CLEANED",
                )
            )
            seg_idx += 1
    db.commit()

    # Run mock analysis + question generation for key demo chapters (zero cost!)
    for code, mode in [("CH-001", "deep"), ("CH-002", "standard"), ("CH-010", "quick"), ("CH-012", "quick")]:
        ch = by_code.get(code)
        if ch:
            analyze_chapter(db, ch.id, provider_mode="mock")
            generate_chapter_questions(db, ch.id, mode=mode, provider_mode="mock", run_validation=True)

    # Link concept prerequisites cleanly
    concepts = db.query(Concept).filter(Concept.course_id == course.id).order_by(Concept.id).all()
    if len(concepts) >= 2:
        root = concepts[0]
        for other in concepts[1:]:
            exists = (
                db.query(ConceptRelationship)
                .filter(ConceptRelationship.from_concept_id == root.id, ConceptRelationship.to_concept_id == other.id)
                .first()
            )
            if not exists:
                db.add(ConceptRelationship(from_concept_id=root.id, to_concept_id=other.id, relation="prerequisite"))
        db.commit()

    # Seed GameTasks from templates if none exist
    if db.query(GameTask).filter(GameTask.course_id == course.id).count() == 0:
        _seed_game_tasks(db, course.id, by_code)


def _seed_game_tasks(db: Session, course_id: int, by_code: dict[str, Chapter]) -> None:
    tasks = [
        (
            "GT-MATCH-01", "term_match", by_code.get("CH-001"), "基礎電學單位配對", 1, 60,
            {"pairs": [["電壓 Voltage", "伏特 (V)"], ["電流 Current", "安培 (A)"], ["電阻 Resistance", "歐姆 (Ω)"], ["功率 Power", "瓦特 (W)"], ["電容 Capacitance", "法拉 (F)"], ["電感 Inductance", "亨利 (H)"]]},
        ),
        (
            "GT-MATCH-02", "term_match", by_code.get("CH-003"), "電路定律中英術語配對", 2, 70,
            {"pairs": [["KCL", "節點電流總和為零"], ["KVL", "迴路電壓總和為零"], ["Thevenin", "電壓源串聯等效內阻"], ["Norton", "電流源並聯等效內阻"], ["RMS", "均方根有效值"]]},
        ),
        (
            "GT-FORM-01", "formula_puzzle", by_code.get("CH-001"), "歐姆與功率公式拼圖", 1, 70,
            {"puzzles": [
                {"prompt": "組合「歐姆定律（求電流）」公式", "answer": ["I", "=", "V", "/", "R"], "distractors": ["×", "R²"]},
                {"prompt": "組合「分壓定律」公式", "answer": ["Vout", "=", "Vin", "×", "R2/(R1+R2)"], "distractors": ["R1/R2"]},
                {"prompt": "組合「RC 時間常數」公式", "answer": ["τ", "=", "R", "×", "C"], "distractors": ["/", "L"]},
                {"prompt": "組合「正弦波有效值」公式", "answer": ["Vrms", "=", "Vpeak", "/", "√2"], "distractors": ["2", "×"]},
            ]},
        ),
        (
            "GT-NUM-01", "numeric_sprint", by_code.get("CH-002"), "直流電路數值快算", 2, 90,
            {"items": [
                {"prompt": "12 V 電源接 4 Ω 電阻，電流 I = ? (A)", "answer": 3.0, "tol": 0.05, "unit": "A", "verifier_key": "ohm_current", "params": {"V": 12, "R": 4}},
                {"prompt": "20 Ω 與 30 Ω 串聯，等效電阻 Req = ? (Ω)", "answer": 50.0, "tol": 0.5, "unit": "Ω", "verifier_key": "series_resistance", "params": {"R": [20, 30]}},
                {"prompt": "兩顆 10 Ω 並聯，等效電阻 Req = ? (Ω)", "answer": 5.0, "tol": 0.1, "unit": "Ω", "verifier_key": "parallel_resistance", "params": {"R": [10, 10]}},
                {"prompt": "12 V 經 100 Ω 與 100 Ω 無負載分壓，Vout = ? (V)", "answer": 6.0, "tol": 0.05, "unit": "V", "verifier_key": "voltage_divider", "params": {"Vin": 12, "R1": 100, "R2": 100}},
                {"prompt": "R = 1000 Ω、C = 100 μF 的 RC 時間常數 τ = ? (s)", "answer": 0.1, "tol": 0.005, "unit": "s", "verifier_key": "rc_tau", "params": {"R": 1000, "C": 0.0001}},
                {"prompt": "峰值 10 V 正弦波的均方根值 Vrms = ? (V)", "answer": 7.071, "tol": 0.02, "unit": "V", "verifier_key": "ac_rms", "params": {"Vpeak": 10}},
            ]},
        ),
        (
            "GT-SCEN-01", "scenario_lab", by_code.get("CH-003"), "實驗室故障情境判斷", 3, 100,
            {"cases": [
                {
                    "situation": "把三用電表轉到 DC A 檔（紅線插 mA），直接並聯碰到 9 V 電池正負極。",
                    "options": ["正常讀到 9 V", "造成短路並燒斷 mA 保險絲", "電表顯示 OL", "電池電壓變兩倍"],
                    "answer": 1,
                    "explain": "電流表內阻極小，絕不可直接並聯跨接在電源兩端，必須斷開支路串聯接入。",
                },
                {
                    "situation": "電路通電中把三用電表轉到 Ω 檔跨量電阻。",
                    "options": ["讀值更精準", "讀值錯誤且顯示 Err／警告，必須先斷電", "會讓電阻變大", "可以順便量電流"],
                    "answer": 1,
                    "explain": "歐姆檔依靠電表內部送出微小測試電流，外部帶電會破壞量測並可能損壞電表。",
                },
                {
                    "situation": "串聯迴路燈泡不亮，電壓表量某條導線兩端讀到 12 V（等於電源電壓）。",
                    "options": ["這條導線非常正常", "這條導線內部斷路（開路）", "燈泡短路了", "電池接反了"],
                    "answer": 1,
                    "explain": "開路時迴路無電流，整個電源電壓會全部落在斷點兩端。",
                },
            ]},
        ),
    ]
    for code, tpl, ch, title, diff, xp, payload in tasks:
        db.add(
            GameTask(
                task_code=code,
                template_key=tpl,
                course_id=course_id,
                chapter_id=ch.id if ch else None,
                title=title,
                difficulty=diff,
                xp_reward=xp,
                payload=payload,
                validation_status="VERIFIED",
                source_type="demo",
                is_demo=True,
            )
        )
    db.commit()


# ---------------------------------------------------------------- Analysis & Question Generation
def analyze_chapter(db: Session, chapter_id: int, *, provider_mode: str | None = None) -> dict[str, Any]:
    ch = db.get(Chapter, chapter_id)
    if not ch:
        raise ValueError("chapter not found")
    video = db.get(Video, ch.video_id)
    segs = (
        db.query(TranscriptSegment)
        .filter(TranscriptSegment.chapter_id == ch.id)
        .order_by(TranscriptSegment.start_sec)
        .all()
    )
    text = "\n".join(s.text_edited or s.text_clean or s.text_raw for s in segs)
    # Also enrich with textbook section summary if linked by title
    mat_sec = db.query(MaterialSection).filter(MaterialSection.video_chapter_title == ch.title).first()
    if mat_sec and not text:
        text = f"教材章節：{mat_sec.code} {mat_sec.title}（PDF 第 {mat_sec.start_page}–{mat_sec.end_page} 頁）"

    provider = get_ai_provider(provider_mode)
    parsed, meta = provider.run_json(
        db,
        stage="analysis",
        prompt_name="concept_extract",
        payload={"chapter_code": ch.chapter_code, "chapter_title": ch.title, "text": text[:6000]},
        schema=ConceptExtractResponse,
        video_id=video.id if video else None,
        chapter_id=ch.id,
    )

    created = []
    for idx, c in enumerate(parsed.concepts, 1):
        code = f"{ch.chapter_code}-C{idx:02d}"
        row = db.query(Concept).filter(Concept.course_id == video.course_id, Concept.concept_code == code).first()
        if not row:
            row = Concept(
                concept_code=code,
                course_id=video.course_id,
                chapter_id=ch.id,
                title_zh=c.title_zh,
                title_en=c.title_en,
                definition=c.definition,
                physical_meaning=c.physical_meaning,
                units=c.units,
                prerequisites=c.prerequisites,
                misconceptions=c.misconceptions,
                applications=c.applications,
                difficulty=c.difficulty,
                source_type="transcript" if segs else "material",
                source_start=ch.start_sec,
                source_end=ch.end_sec,
                confidence=0.9 if provider.name == "deepseek" else 0.85,
            )
            db.add(row)
            db.flush()
            for f in c.formulas:
                db.add(
                    Formula(
                        concept_id=row.id,
                        latex=f.latex,
                        variables=f.variables,
                        conditions=f.conditions,
                        verifier_key=f.verifier_key,
                    )
                )
        created.append({"id": row.id, "concept_code": row.concept_code, "title_zh": row.title_zh})

    ch.analysis_status = "DONE"
    db.commit()
    return {"chapter_id": ch.id, "concepts": created, "meta": meta}


def generate_chapter_questions(
    db: Session,
    chapter_id: int,
    *,
    mode: str = "standard",
    provider_mode: str | None = None,
    run_validation: bool = True,
) -> dict[str, Any]:
    ch = db.get(Chapter, chapter_id)
    if not ch:
        raise ValueError("chapter not found")
    video = db.get(Video, ch.video_id)
    concepts = db.query(Concept).filter(Concept.chapter_id == ch.id).all()
    provider = get_ai_provider(provider_mode)

    parsed, meta = provider.run_json(
        db,
        stage="question_generation",
        prompt_name="question_generate",
        payload={
            "chapter_code": ch.chapter_code,
            "chapter_title": ch.title,
            "mode": mode,
            "concepts": [{"title_zh": c.title_zh, "definition": c.definition} for c in concepts],
        },
        schema=QuestionGenerateResponse,
        video_id=video.id if video else None,
        chapter_id=ch.id,
    )

    out_ids: list[int] = []
    for idx, q in enumerate(parsed.questions, 1):
        qcode = f"{ch.chapter_code}-{mode[:1].upper()}{idx:02d}"
        exists = db.query(Question).filter(Question.course_id == video.course_id, Question.question_code == qcode).first()
        if exists:
            out_ids.append(exists.id)
            continue
        val_status = "NEEDS_REVIEW"
        val_report: dict[str, Any] = {}

        # Step 1: Whitelisted SymPy formula verification when verifier_key is provided
        vkey = q.payload.get("verifier_key")
        vparams = q.payload.get("verifier_params")
        claimed = q.payload.get("numeric_answer")
        if vkey and isinstance(vparams, dict):
            sym_res = verify_formula(vkey, vparams, claimed=claimed)
            val_report["sympy"] = sym_res
            val_status = "VERIFIED" if sym_res.get("ok") else "FAILED_MATH"

        # Step 2: Optional blind AI validation
        if run_validation and val_status != "FAILED_MATH":
            blind, _ = provider.run_json(
                db,
                stage="validation",
                prompt_name="question_blind_validate",
                payload={"question": q.model_dump(exclude={"explanation"})},
                schema=BlindValidateResponse,
                video_id=video.id if video else None,
                chapter_id=ch.id,
            )
            val_report["blind"] = blind.model_dump()
            if not blind.has_ambiguity and blind.solved_answer.strip().lower() == q.correct_answer.strip().lower():
                val_status = "VERIFIED"
            elif val_status != "VERIFIED":
                val_status = "NEEDS_REVIEW"

        row = Question(
            question_code=qcode,
            course_id=video.course_id,
            chapter_id=ch.id,
            question_type=q.question_type,
            difficulty=q.difficulty,
            category=q.category,
            question=q.question,
            correct_answer=q.correct_answer,
            explanation=q.explanation,
            formula=q.formula,
            calculation_steps=q.calculation_steps,
            hint_1=q.hint_1,
            hint_2=q.hint_2,
            payload=q.payload,
            source_type="chapter_start" if not ch.start_sec else "transcript",
            source_start=ch.start_sec,
            source_end=ch.end_sec,
            validation_status=val_status,
            validation_report=val_report,
            tags=q.tags,
            is_demo=(provider.name == "mock"),
        )
        db.add(row)
        db.flush()

        for opt_i, opt_text in enumerate(q.options):
            lbl = chr(ord("A") + opt_i)
            correct_parts = [p.strip().upper() for p in q.correct_answer.split(",")]
            db.add(
                QuestionOption(
                    question_id=row.id,
                    order_index=opt_i,
                    label=lbl,
                    text=opt_text,
                    is_correct=(lbl in correct_parts),
                )
            )
        for c in concepts[:1]:
            db.add(QuestionConcept(question_id=row.id, concept_id=c.id))
        db.add(
            QuestionSource(
                question_id=row.id,
                start_sec=ch.start_sec,
                end_sec=ch.end_sec,
                time_precision="chapter_start",
            )
        )
        out_ids.append(row.id)

    ch.question_status = "DONE"
    db.commit()
    return {"chapter_id": ch.id, "question_ids": out_ids, "count": len(out_ids), "meta": meta}


# ---------------------------------------------------------------- Grading & Spaced Repetition (1/3/7/14/30)
def grade_question_answer(q: Question, user_answer: str) -> bool:
    ua = (user_answer or "").strip()
    ca = (q.correct_answer or "").strip()
    if not ua:
        return False
    if q.question_type in ("calculation", "numeric_input", "fill_blank"):
        try:
            u_num = float(ua)
            target = float(q.payload.get("numeric_answer", ca))
            tol = float(q.payload.get("tolerance", max(abs(target) * 0.02, 0.01)))
            return abs(u_num - target) <= tol
        except ValueError:
            pass
    if q.question_type == "multiple_choice":
        u_set = {x.strip().upper() for x in ua.split(",") if x.strip()}
        c_set = {x.strip().upper() for x in ca.split(",") if x.strip()}
        return u_set == c_set
    if q.question_type == "short_answer":
        kws = q.payload.get("keywords") or []
        if kws:
            return sum(1 for k in kws if k in ua) >= max(1, len(kws) - 1)
    return ua.lower().replace(" ", "") == ca.lower().replace(" ", "")


def record_question_attempt(
    db: Session,
    user: User,
    q: Question,
    user_answer: str,
    *,
    seconds_spent: float = 0,
    used_hint: bool = False,
    mode: str = "practice",
) -> dict[str, Any]:
    is_correct = grade_question_answer(q, user_answer)
    prev_attempts = (
        db.query(QuestionAttempt)
        .filter(QuestionAttempt.user_id == user.id, QuestionAttempt.question_id == q.id)
        .count()
    )
    concept_ids = [r.concept_id for r in db.query(QuestionConcept).filter(QuestionConcept.question_id == q.id).all()]

    att = QuestionAttempt(
        user_id=user.id,
        question_id=q.id,
        chapter_id=q.chapter_id,
        concept_ids=concept_ids,
        difficulty=q.difficulty,
        user_answer=user_answer,
        is_correct=is_correct,
        seconds_spent=seconds_spent,
        used_hint=used_hint,
        attempt_number=prev_attempts + 1,
        mode=mode,
    )
    db.add(att)

    # Update concept mastery
    for cid in concept_ids:
        lp = (
            db.query(LearningProgress)
            .filter(LearningProgress.user_id == user.id, LearningProgress.concept_id == cid)
            .first()
        )
        if not lp:
            lp = LearningProgress(user_id=user.id, concept_id=cid, attempts=0, correct=0, recent=[])
            db.add(lp)
        lp.attempts += 1
        if is_correct:
            lp.correct += 1
        rec = (list(lp.recent or []) + [1 if is_correct else 0])[-10:]
        lp.recent = rec
        lp.mastery = round(sum(rec) / len(rec), 3)
        lp.status = "MASTERED" if lp.mastery >= 0.8 and lp.attempts >= 3 else "IN_PROGRESS"

    # Update Spaced Repetition schedule: 1 / 3 / 7 / 14 / 30 days
    sched = (
        db.query(ReviewSchedule)
        .filter(ReviewSchedule.user_id == user.id, ReviewSchedule.question_id == q.id)
        .first()
    )
    now = utcnow()
    if not sched:
        sched = ReviewSchedule(user_id=user.id, question_id=q.id, stage=0, interval_days=SPACED_INTERVALS[0], due_at=now)
        db.add(sched)

    if is_correct:
        sched.correct_streak = (sched.correct_streak or 0) + 1
        sched.last_result = True
        sched.stage = min(len(SPACED_INTERVALS) - 1, (sched.stage or 0) + (1 if prev_attempts > 0 else 0))
        sched.interval_days = SPACED_INTERVALS[sched.stage]
        sched.due_at = now + timedelta(days=sched.interval_days)
        if sched.in_mistake_book and sched.correct_streak >= 2:
            sched.in_mistake_book = False
    else:
        sched.wrong_count = (sched.wrong_count or 0) + 1
        sched.correct_streak = 0
        sched.last_result = False
        sched.stage = 0
        sched.interval_days = SPACED_INTERVALS[0]
        sched.due_at = now + timedelta(days=SPACED_INTERVALS[0])
        sched.in_mistake_book = True

    # XP (first time correct only, no farming)
    prior_correct = (
        db.query(QuestionAttempt)
        .filter(QuestionAttempt.user_id == user.id, QuestionAttempt.question_id == q.id, QuestionAttempt.is_correct.is_(True))
        .count()
    )
    xp_earned = (15 * q.difficulty) if (is_correct and prior_correct == 0) else 0
    if xp_earned:
        user.xp += xp_earned
        user.level = 1 + user.xp // 300
    user.total_study_seconds += int(max(0, seconds_spent))

    db.commit()
    check_achievements(db, user)
    return {
        "is_correct": is_correct,
        "correct_answer": q.correct_answer,
        "explanation": q.explanation,
        "formula": q.formula,
        "calculation_steps": q.calculation_steps,
        "xp_earned": xp_earned,
        "next_review_days": sched.interval_days,
        "in_mistake_book": sched.in_mistake_book,
    }


def check_achievements(db: Session, user: User) -> list[str]:
    ensure_base_catalog(db)
    unlocked: list[str] = []
    have = {r.achievement_id for r in db.query(UserAchievement).filter(UserAchievement.user_id == user.id).all()}
    total_att = db.query(QuestionAttempt).filter(QuestionAttempt.user_id == user.id).count()
    total_ok = db.query(QuestionAttempt).filter(QuestionAttempt.user_id == user.id, QuestionAttempt.is_correct.is_(True)).count()
    for ach in db.query(Achievement).all():
        if ach.id in have:
            continue
        rule = ach.rule or {}
        hit = False
        if "attempts" in rule and total_att >= rule["attempts"]:
            hit = True
        if "correct" in rule and total_ok >= rule["correct"]:
            hit = True
        if "streak" in rule and user.streak_days >= rule["streak"]:
            hit = True
        if hit:
            db.add(UserAchievement(user_id=user.id, achievement_id=ach.id))
            unlocked.append(ach.name_zh)
    if unlocked:
        db.commit()
    return unlocked


# ---------------------------------------------------------------- Resumable Processing Job
PIPELINE_STEPS = [
    ("import_meta", "1. 載入影片與章節結構"),
    ("clean_transcript", "2. 清理逐字稿與標記術語"),
    ("extract_concepts", "3. AI 萃取知識概念與公式"),
    ("generate_questions", "4. 生成題庫與公式驗算"),
]


def create_pipeline_job(
    db: Session,
    video_id: int,
    *,
    whisper_mode: str = "local",
    question_mode: str = "standard",
    confirmed_paid: bool = False,
    chapter_limit: int = 4,
) -> ProcessingJob:
    video = db.get(Video, video_id)
    if not video:
        raise ValueError("video not found")
    s = get_settings()
    needs_confirm = None
    status = "PENDING"
    if whisper_mode == "openai" and not confirmed_paid:
        dur_min = (video.duration or 600.0) / 60.0
        est_usd = round(dur_min * s.openai_whisper_price_per_minute, 4)
        needs_confirm = {
            "provider": "openai",
            "model": s.openai_transcription_model,
            "duration_minutes": round(dur_min, 1),
            "estimated_cost_usd": est_usd,
            "estimated_cost_twd": round(est_usd * s.usd_to_twd, 1),
            "message": f"雲端語音辨識（whisper-1）預估費用約 US${est_usd:.4f}（NT${est_usd * s.usd_to_twd:.1f}），需確認後才開始。",
        }
        status = "NEEDS_CONFIRMATION"

    job = ProcessingJob(
        video_id=video_id,
        job_type="pipeline",
        status=status,
        current_step=PIPELINE_STEPS[0][0],
        progress=0.0,
        message="等待確認費用" if needs_confirm else "已排程",
        options={"whisper_mode": whisper_mode, "question_mode": question_mode, "chapter_limit": chapter_limit},
        needs_confirmation=needs_confirm,
    )
    db.add(job)
    db.flush()
    for i, (key, name_zh) in enumerate(PIPELINE_STEPS):
        db.add(ProcessingStep(job_id=job.id, key=key, name_zh=name_zh, order_index=i, status="PENDING"))
    db.commit()
    db.refresh(job)
    return job


def start_job_background(job_id: int) -> None:
    threading.Thread(target=_run_job, args=(job_id,), daemon=True).start()


def _run_job(job_id: int) -> None:
    db = SessionLocal()
    try:
        job = db.get(ProcessingJob, job_id)
        if not job or job.status in ("CANCELLED", "NEEDS_CONFIRMATION"):
            return
        job.status = "RUNNING"
        job.started_at = job.started_at or utcnow()
        job.worker_heartbeat = utcnow()
        db.commit()

        video = db.get(Video, job.video_id)
        steps = db.query(ProcessingStep).filter(ProcessingStep.job_id == job.id).order_by(ProcessingStep.order_index).all()
        opts = job.options or {}
        qmode = opts.get("question_mode", "standard")
        ch_limit = int(opts.get("chapter_limit", 4))

        for idx, st in enumerate(steps):
            db.refresh(job)
            if job.requested_action == "cancel":
                job.status = "CANCELLED"
                job.message = "已取消"
                db.commit()
                return
            if job.requested_action == "pause":
                job.status = "PAUSED"
                job.message = f"暫停於：{st.name_zh}"
                db.commit()
                return
            if st.status == "DONE":
                continue

            st.status = "RUNNING"
            st.started_at = utcnow()
            job.current_step = st.key
            job.message = st.name_zh
            job.worker_heartbeat = utcnow()
            db.commit()

            try:
                if st.key == "import_meta":
                    chs = db.query(Chapter).filter(Chapter.video_id == video.id).all()
                    segs = db.query(TranscriptSegment).filter(TranscriptSegment.video_id == video.id).order_by(TranscriptSegment.start_sec).all()
                    if chs and segs:
                        ch_dicts = [{"order": c.order_index, "start_sec": c.start_sec, "end_sec": c.end_sec} for c in chs]
                        seg_dicts = [{"start_sec": s.start_sec, "end_sec": s.end_sec} for s in segs]
                        mapping = assign_segments(seg_dicts, ch_dicts)
                        ch_by_order = {c.order_index: c.id for c in chs}
                        for order_i, seg_idxs in mapping.items():
                            for si in seg_idxs:
                                segs[si].chapter_id = ch_by_order[order_i]
                        db.commit()
                    st.detail = {"chapters": len(chs), "segments": len(segs)}
                elif st.key == "clean_transcript":
                    segs = db.query(TranscriptSegment).filter(TranscriptSegment.video_id == video.id, TranscriptSegment.status == "RAW").limit(80).all()
                    if segs:
                        provider = get_ai_provider()
                        res, _ = provider.run_json(
                            db,
                            stage="transcript_clean",
                            prompt_name="transcript_clean",
                            payload={"segments": [{"seg_index": s.seg_index, "text_raw": s.text_raw} for s in segs]},
                            schema=TranscriptCleanResponse,
                            video_id=video.id,
                        )
                        by_idx = {x.seg_index: x for x in res.segments}
                        for s in segs:
                            if s.seg_index in by_idx:
                                item = by_idx[s.seg_index]
                                s.text_clean = item.text_clean
                                s.terms = item.terms
                                s.requires_visual_context = item.requires_visual_context
                                s.status = "CLEANED"
                        db.commit()
                    st.detail = {"cleaned": len(segs)}
                elif st.key == "extract_concepts":
                    chs = (
                        db.query(Chapter)
                        .filter(Chapter.video_id == video.id, Chapter.is_teaching.is_(True))
                        .order_by(Chapter.order_index)
                        .limit(ch_limit)
                        .all()
                    )
                    n_concepts = 0
                    for c in chs:
                        r = analyze_chapter(db, c.id)
                        n_concepts += len(r["concepts"])
                    st.detail = {"chapters": len(chs), "concepts": n_concepts}
                elif st.key == "generate_questions":
                    chs = (
                        db.query(Chapter)
                        .filter(Chapter.video_id == video.id, Chapter.is_teaching.is_(True))
                        .order_by(Chapter.order_index)
                        .limit(ch_limit)
                        .all()
                    )
                    n_q = 0
                    for c in chs:
                        r = generate_chapter_questions(db, c.id, mode=qmode, run_validation=True)
                        n_q += r["count"]
                    st.detail = {"chapters": len(chs), "questions": n_q}

                st.status = "DONE"
                st.progress = 1.0
                st.finished_at = utcnow()
                job.progress = round((idx + 1) / len(steps), 3)
                db.commit()
            except Exception as exc:
                st.status = "FAILED"
                st.message = str(exc)[:300]
                job.status = "FAILED"
                job.error = str(exc)[:500]
                db.commit()
                return

        job.status = "DONE"
        job.progress = 1.0
        job.message = "處理完成"
        job.finished_at = utcnow()
        db.commit()
    finally:
        db.close()


def extract_keyframe(video_path: Path, time_sec: float, out_path: Path) -> bool:
    """Safely invoke FFmpeg with an argument list (never shell=True) to capture a single keyframe."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["ffmpeg", "-y", "-ss", f"{max(0.0, time_sec):.2f}", "-i", str(video_path), "-frames:v", "1", "-q:v", "3", str(out_path)]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    return res.returncode == 0 and out_path.is_file()
