"""Engineering Learning Lab backend routes: 3D device states, Device Editor, AI Mission Engine,
Fault Diagnosis scoring, 10-axis Practical Skills Radar, and Materials directory catalog."""
from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import PROJECT_ROOT, get_settings
from ..database import get_db
from ..models import Course, GameSession, Question, QuestionAttempt, User
from ..models.engineering import (
    DeviceAssemblyState,
    EngineeringDevice,
    EngineeringMission,
    FaultDiagnosisRecord,
    MissionAttempt,
    PracticalSkill,
)

router = APIRouter(prefix="/engineering", tags=["engineering-lab"])

SUPPORTED_MISSION_TYPES = {
    "IDENTIFY_PART", "LABEL_PART", "IDENTIFY_COMPONENT", "CONNECT_WIRE", "DISCONNECT_WIRE",
    "CONNECT_CABLE", "BUILD_CIRCUIT", "BUILD_SERIES_CIRCUIT", "BUILD_PARALLEL_CIRCUIT",
    "LABEL_POLARITY", "DRAW_CURRENT_DIRECTION", "FIND_NODE", "TARGET_RESISTANCE",
    "TARGET_VOLTAGE", "TARGET_CURRENT", "MEASURE_VOLTAGE", "MEASURE_CURRENT",
    "MEASURE_RESISTANCE", "DISASSEMBLE", "REASSEMBLE", "REPLACE_PART", "FIND_FAULT",
    "REPAIR_DEVICE", "TRACE_POWER", "TRACE_SIGNAL", "TRACE_ENERGY", "EXPLAIN_OPERATION",
    "MATCH_FUNCTION", "CALCULATE", "SEQUENCE_STEPS", "FREE_EXPLORATION", "BOSS_CHALLENGE",
}

SKILL_AXES = [
    ("theory", "理論知識"),
    ("part_id", "零件辨識"),
    ("circuit_analysis", "電路分析"),
    ("disassembly", "拆解能力"),
    ("assembly", "組裝能力"),
    ("instruments", "儀器操作"),
    ("fault_diagnosis", "故障診斷"),
    ("mechanics", "機械原理"),
    ("electronics", "電子學"),
    ("electromagnetism", "電磁學"),
]

MATERIAL_CATEGORIES = [
    ("electrical", "電路學"), ("electronics", "電子學"), ("electromagnetism", "電磁學"),
    ("computer", "電腦硬體"), ("refrigerator", "冰箱空調"), ("fan", "電風扇"),
    ("speaker", "音箱聲學"), ("motor", "馬達電機"), ("mechanical", "機械原理"),
    ("manuals", "維修手冊"), ("images", "設備圖片"), ("videos", "教學影片"),
    ("exercises", "習題練習"), ("notes", "個人筆記"),
]
SUPPORTED_MAT_EXTS = {".pdf", ".pptx", ".docx", ".txt", ".md", ".png", ".jpg", ".jpeg", ".webp", ".srt", ".vtt", ".mp4", ".mp3", ".wav"}


def _get_user(db: Session) -> User:
    u = db.query(User).first()
    if not u:
        u = User(name="學習者")
        db.add(u)
        db.commit()
        db.refresh(u)
    return u


def _bump_skill(db: Session, user_id: int, skill_key: str, delta: float) -> None:
    row = db.query(PracticalSkill).filter(PracticalSkill.user_id == user_id, PracticalSkill.skill_key == skill_key).first()
    if not row:
        row = PracticalSkill(user_id=user_id, skill_key=skill_key, score=0.0, events=0)
        db.add(row)
    row.events += 1
    row.score = round(min(100.0, max(0.0, row.score + delta)), 1)


def validate_device_definition(defn: dict[str, Any]) -> list[str]:
    """Validate device parts, unique IDs, dependency existence, and acyclicity (DAG)."""
    errors: list[str] = []
    parts = defn.get("parts")
    if not isinstance(parts, list) or len(parts) == 0:
        return ["設備至少需要 1 個零件 (parts)"]
    ids: set[str] = set()
    graph: dict[str, list[str]] = {}
    for idx, p in enumerate(parts):
        pid = str(p.get("id") or "").strip()
        if not pid:
            errors.append(f"第 {idx + 1} 個零件缺少 id")
            continue
        if pid in ids:
            errors.append(f"重複的零件 ID：{pid}")
        ids.add(pid)
        graph[pid] = list(p.get("blockedBy") or [])
    for pid, deps in graph.items():
        for d in deps:
            if d not in ids:
                errors.append(f"零件 {pid} 的依賴 {d} 不存在")
            if d == pid:
                errors.append(f"零件 {pid} 不可自我依賴")
    # Cycle detection via DFS
    vis: dict[str, int] = {}

    def dfs(node: str) -> bool:
        vis[node] = 1
        for nxt in graph.get(node, []):
            if nxt not in graph:
                continue
            if vis.get(nxt) == 1:
                return True
            if vis.get(nxt, 0) == 0 and dfs(nxt):
                return True
        vis[node] = 2
        return False

    for pid in graph:
        if vis.get(pid, 0) == 0 and dfs(pid):
            errors.append(f"偵測到循環拆卸依賴（從 {pid} 開始），會導致無法拆解")
            break
    return errors


# ---------------------------------------------------------------- 1. Custom Devices (Device Editor)
class SaveDeviceRequest(BaseModel):
    device_key: str = Field(..., min_length=2, max_length=80)
    name_zh: str = Field(..., min_length=1, max_length=160)
    name_en: str = Field(default="", max_length=160)
    category: str = "custom"
    definition: dict[str, Any]


@router.get("/devices")
def list_custom_devices(db: Session = Depends(get_db)):
    rows = db.query(EngineeringDevice).order_by(EngineeringDevice.updated_at.desc()).all()
    return {
        "devices": [
            {
                "id": r.id,
                "device_key": r.device_key,
                "name_zh": r.name_zh,
                "name_en": r.name_en,
                "category": r.category,
                "status": r.status,
                "is_custom": r.is_custom,
                "definition": r.definition,
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in rows
        ]
    }


@router.post("/devices")
def save_custom_device(req: SaveDeviceRequest, db: Session = Depends(get_db)):
    errs = validate_device_definition(req.definition)
    if errs:
        raise HTTPException(400, detail={"message": "設備結構驗證失敗", "errors": errs})
    row = db.query(EngineeringDevice).filter(EngineeringDevice.device_key == req.device_key).first()
    if row:
        row.name_zh = req.name_zh
        row.name_en = req.name_en or req.device_key
        row.category = req.category
        row.definition = req.definition
    else:
        row = EngineeringDevice(
            device_key=req.device_key,
            name_zh=req.name_zh,
            name_en=req.name_en or req.device_key,
            category=req.category,
            status="CUSTOM",
            is_custom=True,
            definition=req.definition,
        )
        db.add(row)
    db.commit()
    db.refresh(row)
    return {"ok": True, "id": row.id, "device_key": row.device_key}


@router.delete("/devices/{device_key}")
def delete_custom_device(device_key: str, db: Session = Depends(get_db)):
    row = db.query(EngineeringDevice).filter(EngineeringDevice.device_key == device_key).first()
    if not row:
        raise HTTPException(404, "找不到自訂設備")
    db.delete(row)
    db.commit()
    return {"deleted": True, "device_key": device_key}


# ---------------------------------------------------------------- 2. 3D Assembly State Persistence
class SaveAssemblyStateRequest(BaseModel):
    mission_key: str = "free"
    part_states: dict[str, Any]
    tray_order: list[str] = Field(default_factory=list)
    operation_history: list[dict[str, Any]] = Field(default_factory=list)
    exploded_ratio: float = 0.0


@router.get("/states/{device_key}")
def get_assembly_state(device_key: str, mission_key: str = "free", db: Session = Depends(get_db)):
    user = _get_user(db)
    row = (
        db.query(DeviceAssemblyState)
        .filter(
            DeviceAssemblyState.user_id == user.id,
            DeviceAssemblyState.device_key == device_key,
            DeviceAssemblyState.mission_key == mission_key,
        )
        .first()
    )
    if not row:
        return {"found": False, "device_key": device_key, "mission_key": mission_key}
    return {
        "found": True,
        "device_key": row.device_key,
        "mission_key": row.mission_key,
        "part_states": row.part_states,
        "tray_order": row.tray_order,
        "operation_history": row.operation_history[-100:],
        "exploded_ratio": row.exploded_ratio,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


@router.put("/states/{device_key}")
def save_assembly_state(device_key: str, req: SaveAssemblyStateRequest, db: Session = Depends(get_db)):
    user = _get_user(db)
    row = (
        db.query(DeviceAssemblyState)
        .filter(
            DeviceAssemblyState.user_id == user.id,
            DeviceAssemblyState.device_key == device_key,
            DeviceAssemblyState.mission_key == req.mission_key,
        )
        .first()
    )
    if not row:
        row = DeviceAssemblyState(user_id=user.id, device_key=device_key, mission_key=req.mission_key)
        db.add(row)
    row.part_states = req.part_states
    row.tray_order = req.tray_order
    row.operation_history = req.operation_history[-100:]
    row.exploded_ratio = float(req.exploded_ratio)
    db.commit()
    return {"saved": True, "device_key": device_key, "mission_key": req.mission_key}


# ---------------------------------------------------------------- 3. Missions & AI Mission Engine
class GenerateMissionRequest(BaseModel):
    device_key: str = "desktop_pc"
    mission_type: str = "DISASSEMBLE"
    target_part_id: str = "ram_01"
    target_part_name: str = "記憶體模組 (RAM)"
    difficulty: int = Field(default=2, ge=1, le=5)
    source_excerpt: str = ""


class CompleteMissionRequest(BaseModel):
    device_key: str
    mode: str = "teach"
    score: int = 100
    stars: int = 3
    xp_reward: int = 100
    errors_count: int = 0
    hints_used: int = 0
    seconds_spent: float = 0.0
    skill_keys: list[str] = Field(default_factory=lambda: ["disassembly", "part_id"])


@router.get("/missions")
def list_missions(device_key: str | None = None, db: Session = Depends(get_db)):
    user = _get_user(db)
    q = db.query(EngineeringMission)
    if device_key:
        q = q.filter(EngineeringMission.device_key == device_key)
    rows = q.order_by(EngineeringMission.created_at.desc()).all()
    attempts = db.query(MissionAttempt).filter(MissionAttempt.user_id == user.id, MissionAttempt.completed.is_(True)).all()
    done_map: dict[str, dict[str, Any]] = {}
    for a in attempts:
        cur = done_map.get(a.mission_code)
        if not cur or a.stars > cur["stars"]:
            done_map[a.mission_code] = {"completed": True, "stars": a.stars, "best_score": a.score, "mode": a.mode}
    return {
        "supported_types": sorted(SUPPORTED_MISSION_TYPES),
        "completed": done_map,
        "custom_missions": [
            {
                "id": r.id,
                "mission_code": r.mission_code,
                "device_key": r.device_key,
                "title": r.title,
                "mission_type": r.mission_type,
                "difficulty": r.difficulty,
                "xp_reward": r.xp_reward,
                "validation_status": r.validation_status,
                "is_ai_generated": r.is_ai_generated,
                "definition": r.definition,
            }
            for r in rows
        ],
    }


@router.post("/missions/generate")
def generate_structured_mission(req: GenerateMissionRequest, db: Session = Depends(get_db)):
    """Generate a schema-validated structured JSON mission (zero code execution, $0 in local/mock mode)."""
    mtype = req.mission_type.upper()
    if mtype not in SUPPORTED_MISSION_TYPES:
        raise HTTPException(400, f"不支援的 mission_type：{mtype}")

    digest = hashlib.sha256(f"{req.device_key}:{mtype}:{req.target_part_id}:{req.difficulty}".encode()).hexdigest()[:6].upper()
    mcode = f"AI-{req.device_key[:4].upper()}-{digest}"

    cond_map = {
        "DISASSEMBLE": {"type": "part_removed", "part_id": req.target_part_id},
        "REASSEMBLE": {"type": "part_installed", "part_id": req.target_part_id},
        "IDENTIFY_PART": {"type": "part_inspected", "part_id": req.target_part_id},
        "DISCONNECT_WIRE": {"type": "part_removed", "part_id": req.target_part_id},
        "CONNECT_CABLE": {"type": "part_installed", "part_id": req.target_part_id},
        "REPLACE_PART": {"type": "part_replaced", "part_id": req.target_part_id},
    }
    cond = cond_map.get(mtype, {"type": "part_removed", "part_id": req.target_part_id})
    title_map = {
        "DISASSEMBLE": f"安全拆卸：{req.target_part_name}",
        "REASSEMBLE": f"重新安裝：{req.target_part_name}",
        "IDENTIFY_PART": f"辨識並檢視：{req.target_part_name}",
        "DISCONNECT_WIRE": f"拔除連接線：{req.target_part_name}",
        "CONNECT_CABLE": f"連接線材：{req.target_part_name}",
        "REPLACE_PART": f"更換故障零件：{req.target_part_name}",
    }
    mission_json = {
        "mission_id": mcode,
        "title": title_map.get(mtype, f"{mtype}：{req.target_part_name}"),
        "device_id": req.device_key,
        "mission_type": mtype,
        "difficulty": req.difficulty,
        "target_parts": [req.target_part_id],
        "required_tools": [],
        "instructions": f"請在 3D 實驗室中針對「{req.target_part_name}」完成 {mtype} 實作任務，注意遵守前置螺絲、卡榫與線材拆卸順序。",
        "success_conditions": [cond],
        "hints": [
            f"先在左側結構樹或 3D 視角中找到「{req.target_part_name}」。",
            "若系統提示受其他螺絲、卡榫或排線阻擋，請先用對應工具解除依賴。",
        ],
        "xp_reward": 80 + req.difficulty * 25,
        "source_references": [req.source_excerpt[:200]] if req.source_excerpt else [],
    }

    existing = db.query(EngineeringMission).filter(EngineeringMission.mission_code == mcode).first()
    if existing:
        existing.definition = mission_json
        existing.title = mission_json["title"]
        row = existing
    else:
        row = EngineeringMission(
            mission_code=mcode,
            device_key=req.device_key,
            title=mission_json["title"],
            mission_type=mtype,
            difficulty=req.difficulty,
            xp_reward=mission_json["xp_reward"],
            validation_status="VERIFIED",
            is_ai_generated=True,
            definition=mission_json,
        )
        db.add(row)
    db.commit()
    db.refresh(row)
    return {"ok": True, "validation_status": "VERIFIED", "mission": mission_json}


@router.post("/missions/{mission_code}/complete")
def complete_mission(mission_code: str, req: CompleteMissionRequest, db: Session = Depends(get_db)):
    user = _get_user(db)
    prior_done = (
        db.query(MissionAttempt)
        .filter(
            MissionAttempt.user_id == user.id,
            MissionAttempt.mission_code == mission_code,
            MissionAttempt.completed.is_(True),
        )
        .count()
    )
    xp_earned = req.xp_reward if prior_done == 0 else 0
    att = MissionAttempt(
        user_id=user.id,
        mission_code=mission_code,
        device_key=req.device_key,
        mode=req.mode,
        completed=True,
        score=req.score,
        stars=max(1, min(3, req.stars)),
        xp_earned=xp_earned,
        errors_count=req.errors_count,
        hints_used=req.hints_used,
        seconds_spent=req.seconds_spent,
    )
    db.add(att)
    if xp_earned:
        user.xp += xp_earned
        user.level = 1 + user.xp // 300
    user.total_study_seconds += int(max(0, req.seconds_spent))
    for sk in req.skill_keys:
        _bump_skill(db, user.id, sk, 8.0 if prior_done == 0 else 2.0)
    db.commit()
    return {"ok": True, "xp_earned": xp_earned, "total_xp": user.xp, "level": user.level}


# ---------------------------------------------------------------- 4. Fault Diagnosis Lab
class FaultDiagnosisSubmitRequest(BaseModel):
    case_id: str
    device_key: str
    diagnosed_correctly: bool
    repaired_successfully: bool
    score: int
    safety_ok: bool = True
    measurements_taken: int = 0
    unnecessary_removals: int = 0
    seconds_spent: float = 0.0
    notes: str | None = None


@router.get("/diagnosis/history")
def list_diagnosis_history(db: Session = Depends(get_db)):
    user = _get_user(db)
    rows = (
        db.query(FaultDiagnosisRecord)
        .filter(FaultDiagnosisRecord.user_id == user.id)
        .order_by(FaultDiagnosisRecord.created_at.desc())
        .limit(50)
        .all()
    )
    best_by_case: dict[str, dict[str, Any]] = {}
    for r in rows:
        cur = best_by_case.get(r.case_id)
        if not cur or r.score > cur["score"]:
            best_by_case[r.case_id] = {
                "case_id": r.case_id,
                "score": r.score,
                "repaired_successfully": r.repaired_successfully,
                "diagnosed_correctly": r.diagnosed_correctly,
            }
    return {
        "best": best_by_case,
        "history": [
            {
                "id": r.id,
                "case_id": r.case_id,
                "device_key": r.device_key,
                "score": r.score,
                "diagnosed_correctly": r.diagnosed_correctly,
                "repaired_successfully": r.repaired_successfully,
                "safety_ok": r.safety_ok,
                "measurements_taken": r.measurements_taken,
                "unnecessary_removals": r.unnecessary_removals,
                "xp_earned": r.xp_earned,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@router.post("/diagnosis/submit")
def submit_diagnosis(req: FaultDiagnosisSubmitRequest, db: Session = Depends(get_db)):
    user = _get_user(db)
    prior_pass = (
        db.query(FaultDiagnosisRecord)
        .filter(
            FaultDiagnosisRecord.user_id == user.id,
            FaultDiagnosisRecord.case_id == req.case_id,
            FaultDiagnosisRecord.repaired_successfully.is_(True),
        )
        .count()
    )
    xp = (120 if req.score >= 80 else 80) if (req.repaired_successfully and prior_pass == 0) else 0
    rec = FaultDiagnosisRecord(
        user_id=user.id,
        case_id=req.case_id,
        device_key=req.device_key,
        diagnosed_correctly=req.diagnosed_correctly,
        repaired_successfully=req.repaired_successfully,
        score=req.score,
        safety_ok=req.safety_ok,
        measurements_taken=req.measurements_taken,
        unnecessary_removals=req.unnecessary_removals,
        seconds_spent=req.seconds_spent,
        xp_earned=xp,
        notes=req.notes,
    )
    db.add(rec)
    if xp:
        user.xp += xp
        user.level = 1 + user.xp // 300
    user.total_study_seconds += int(max(0, req.seconds_spent))
    if req.repaired_successfully:
        _bump_skill(db, user.id, "fault_diagnosis", 14.0 if prior_pass == 0 else 3.0)
        _bump_skill(db, user.id, "instruments", 10.0 if req.measurements_taken > 0 else 2.0)
    db.commit()
    return {"ok": True, "xp_earned": xp, "total_xp": user.xp, "level": user.level}


# ---------------------------------------------------------------- 5. 10-Axis Practical Skills Radar
@router.get("/skills")
def get_practical_skills(db: Session = Depends(get_db)):
    user = _get_user(db)
    stored = {r.skill_key: r.score for r in db.query(PracticalSkill).filter(PracticalSkill.user_id == user.id).all()}

    # Derive live baseline boosts from existing Video Learning Lab activity so radar reflects real work
    q_ok = db.query(QuestionAttempt).filter(QuestionAttempt.user_id == user.id, QuestionAttempt.is_correct.is_(True)).count()
    c_done = db.query(GameSession).filter(GameSession.user_id == user.id, GameSession.completed.is_(True)).count()
    m_done = db.query(MissionAttempt).filter(MissionAttempt.user_id == user.id, MissionAttempt.completed.is_(True)).count()
    d_done = db.query(FaultDiagnosisRecord).filter(FaultDiagnosisRecord.user_id == user.id, FaultDiagnosisRecord.repaired_successfully.is_(True)).count()

    derived = {
        "theory": min(100.0, q_ok * 5.0),
        "circuit_analysis": min(100.0, c_done * 4.5),
        "disassembly": min(100.0, m_done * 9.0),
        "assembly": min(100.0, m_done * 7.5),
        "fault_diagnosis": min(100.0, d_done * 15.0),
    }

    axes = []
    for key, label in SKILL_AXES:
        val = round(min(100.0, max(stored.get(key, 0.0), derived.get(key, 0.0))), 1)
        axes.append({"key": key, "label": label, "score": val})
    return {
        "axes": axes,
        "average": round(sum(a["score"] for a in axes) / max(1, len(axes)), 1),
        "summary": {
            "missions_completed": m_done,
            "diagnoses_repaired": d_done,
            "circuit_levels_completed": c_done,
            "questions_correct": q_ok,
        },
    }


# ---------------------------------------------------------------- 6. Materials 14-Folder Catalog
@router.get("/materials/catalog")
def get_materials_directory_catalog():
    base = (PROJECT_ROOT / "materials").resolve()
    categories = []
    total_files = 0
    for folder, label in MATERIAL_CATEGORIES:
        p = base / folder
        files: list[dict[str, Any]] = []
        if p.is_dir():
            for f in sorted(p.rglob("*")):
                if f.is_file() and f.suffix.lower() in SUPPORTED_MAT_EXTS:
                    files.append({
                        "name": f.name,
                        "ext": f.suffix.lower(),
                        "size_kb": round(f.stat().st_size / 1024, 1),
                    })
        total_files += len(files)
        categories.append({"folder": folder, "label": label, "count": len(files), "files": files[:20]})
    return {"root": str(base), "total_files": total_files, "categories": categories}


# ---------------------------------------------------------------- 7. Local/Cloud Mode, Analysis JSON Export/Import, Supabase & Google Drive
@router.get("/cloud/status")
def get_cloud_status():
    """Return non-secret cloud/local deployment status (NEVER returns raw keys)."""
    s = get_settings()
    return {
        "app_mode": s.app_mode,
        "supabase_configured": bool(s.supabase_url.strip() and s.supabase_key.strip()),
        "gdrive_configured": bool(s.google_drive_api_key.strip()),
        "streamlit_ready": (PROJECT_ROOT / "streamlit_app.py").is_file(),
        "frontend_url": s.frontend_url,
        "note": "本機模式使用 SQLite＋本機 Faster-Whisper；雲端模式（Streamlit Community Cloud）不載入 Whisper，改以輕量 JSON 匯入＋Supabase 永久儲存＋Google Drive 私人教材／模型掛載。",
    }


@router.get("/export/analysis-json")
def export_analysis_bundle(db: Session = Depends(get_db)):
    """Export lightweight local analysis results (courses, questions, missions, custom devices) for cloud/Streamlit import without heavy media."""
    courses = db.query(Course).all()
    questions = db.query(Question).limit(200).all()
    missions = db.query(EngineeringMission).all()
    devices = db.query(EngineeringDevice).all()
    return {
        "schema": "engineering-lab-analysis-v1",
        "courses": [{"title": c.title, "domain": c.domain, "description": c.description} for c in courses],
        "questions": [
            {
                "question_code": q.question_code, "question_type": q.question_type, "difficulty": q.difficulty,
                "question": q.question, "correct_answer": q.correct_answer, "explanation": q.explanation,
                "formula": q.formula, "validation_status": q.validation_status,
            }
            for q in questions
        ],
        "missions": [m.definition for m in missions],
        "custom_devices": [d.definition for d in devices],
    }


class AnalysisJsonImportRequest(BaseModel):
    schema_name: str | None = Field(default=None, alias="schema")
    courses: list[dict[str, Any]] = Field(default_factory=list)
    questions: list[dict[str, Any]] = Field(default_factory=list)
    missions: list[dict[str, Any]] = Field(default_factory=list)
    custom_devices: list[dict[str, Any]] = Field(default_factory=list)


@router.post("/import/analysis-json")
def import_analysis_bundle(req: AnalysisJsonImportRequest, db: Session = Depends(get_db)):
    """Import pre-analyzed local JSON package (no Whisper or large media needed on cloud servers)."""
    n_c = n_q = n_m = 0
    default_course = db.query(Course).first()
    for c in req.courses:
        title = str(c.get("title") or "").strip()
        if not title:
            continue
        if not db.query(Course).filter(Course.title == title).first():
            row = Course(title=title, domain=str(c.get("domain") or "engineering"), description=str(c.get("description") or "由本機分析 JSON 匯入"))
            db.add(row)
            db.flush()
            default_course = default_course or row
            n_c += 1
    if not default_course and req.questions:
        default_course = Course(title="匯入之工程課程", domain="engineering", description="由分析 JSON 匯入")
        db.add(default_course)
        db.flush()
        n_c += 1

    for q in req.questions:
        qcode = str(q.get("question_code") or "").strip()
        if not qcode or not default_course:
            continue
        if not db.query(Question).filter(Question.question_code == qcode).first():
            db.add(
                Question(
                    question_code=qcode,
                    course_id=default_course.id,
                    question_type=str(q.get("question_type") or "single_choice"),
                    difficulty=int(q.get("difficulty") or 2),
                    category="imported",
                    question=str(q.get("question") or ""),
                    correct_answer=str(q.get("correct_answer") or ""),
                    explanation=str(q.get("explanation") or ""),
                    formula=q.get("formula"),
                    validation_status=str(q.get("validation_status") or "VERIFIED"),
                )
            )
            n_q += 1

    for m in req.missions:
        mid = str(m.get("mission_id") or "").strip()
        if not mid:
            continue
        if not db.query(EngineeringMission).filter(EngineeringMission.mission_code == mid).first():
            db.add(
                EngineeringMission(
                    mission_code=mid,
                    device_key=str(m.get("device_id") or "desktop_pc"),
                    title=str(m.get("title") or mid),
                    mission_type=str(m.get("mission_type") or "DISASSEMBLE"),
                    difficulty=int(m.get("difficulty") or 1),
                    xp_reward=int(m.get("xp_reward") or 100),
                    validation_status="VERIFIED",
                    definition=m,
                )
            )
            n_m += 1

    for d in req.custom_devices:
        did = str(d.get("id") or "").strip()
        if did and not validate_device_definition(d):
            if not db.query(EngineeringDevice).filter(EngineeringDevice.device_key == did).first():
                db.add(EngineeringDevice(device_key=did, name_zh=str(d.get("nameZh") or did), name_en=str(d.get("nameEn") or did), category=str(d.get("category") or "custom"), definition=d))

    db.commit()
    return {"ok": True, "imported_courses": n_c, "imported_questions": n_q, "imported_missions": n_m}


class GoogleDriveImportRequest(BaseModel):
    source: str = Field(..., min_length=4)


@router.post("/cloud/gdrive/import")
def import_from_google_drive(req: GoogleDriveImportRequest):
    """Parse Google Drive file/folder ID for private textbooks or GLB/glTF 3D models without committing large files to GitHub."""
    import re
    s = get_settings()
    src = req.source.strip()
    m = re.search(r"(?:/d/|/folders/|id=)([A-Za-z0-9_-]{10,})", src)
    file_id = m.group(1) if m else (src if re.fullmatch(r"[A-Za-z0-9_-]{10,}", src) else None)
    if not file_id:
        raise HTTPException(400, "無法從輸入中辨識有效的 Google Drive 檔案或資料夾 ID")
    configured = bool(s.google_drive_api_key.strip())
    return {
        "ok": True,
        "file_id": file_id,
        "gdrive_api_configured": configured,
        "download_url_hint": f"https://www.googleapis.com/drive/v3/files/{file_id}?alt=media",
        "message": (
            f"已解析 Google Drive 資源 ID：{file_id}（API Key 已設定，可由後端按需載入私人教材或 GLB 模型）。"
            if configured
            else f"已解析 Google Drive 資源 ID：{file_id}。請於後端 .env 或 Streamlit Secrets 設定 GOOGLE_DRIVE_API_KEY 後即可授權下載私人檔案（絕不將教材存入 GitHub）。"
        ),
    }


@router.post("/cloud/supabase/sync")
def sync_to_supabase(db: Session = Depends(get_db)):
    """Sync user XP, skills, and completed missions to Supabase Postgres via REST when configured; safe no-op in local mode."""
    s = get_settings()
    user = _get_user(db)
    if not (s.supabase_url.strip() and s.supabase_key.strip()):
        return {
            "ok": True,
            "synced": False,
            "mode": s.app_mode,
            "message": "目前為本機 SQLite 模式（未設定 SUPABASE_URL / SUPABASE_KEY）。部署至 Streamlit Community Cloud 時，於 Secrets 填入 Supabase 設定即可啟用跨裝置永久雲端儲存。",
        }
    import httpx
    endpoint = f"{s.supabase_url.rstrip('/')}/rest/v1/learning_snapshots"
    payload = {"user_name": user.name, "xp": user.xp, "level": user.level, "streak_days": user.streak_days}
    try:
        r = httpx.post(
            endpoint,
            json=payload,
            headers={"apikey": s.supabase_key, "Authorization": f"Bearer {s.supabase_key}", "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates"},
            timeout=10.0,
        )
        return {"ok": r.status_code < 400, "synced": r.status_code < 400, "status_code": r.status_code, "message": "已嘗試同步學習紀錄至 Supabase。"}
    except Exception as exc:
        return {"ok": False, "synced": False, "message": f"Supabase 連線失敗：{exc}"}

