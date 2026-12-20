"""End-to-end backend tests for Phases 3–10 (zero API cost, uses MockAIProvider)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.formula_verifier import verify_formula
from app.services.subtitle_service import (
    export_transcript,
    extract_youtube_id,
    parse_srt_or_vtt,
    pick_best_subtitle,
    to_traditional_tw,
)


@pytest.fixture(scope="module")
def client():
    app = create_app()
    with TestClient(app) as c:
        yield c


# ---------------------------------------------------------------- 1. Electrical calculations (whitelisted SymPy)
def test_electrical_formula_verifications():
    # Ohm's law: 12V / 4Ω = 3A
    r1 = verify_formula("ohm_current", {"V": 12, "R": 4}, claimed=3.0)
    assert r1["ok"] and abs(r1["expected"] - 3.0) < 1e-6

    # Series: 20Ω + 30Ω = 50Ω
    r2 = verify_formula("series_resistance", {"R": [20, 30]}, claimed=50.0)
    assert r2["ok"] and abs(r2["expected"] - 50.0) < 1e-6

    # Parallel: 10Ω || 10Ω = 5Ω
    r3 = verify_formula("parallel_resistance", {"R": [10, 10]}, claimed=5.0)
    assert r3["ok"] and abs(r3["expected"] - 5.0) < 1e-6

    # Unloaded voltage divider: 12V, 100Ω, 100Ω -> 6V
    r4 = verify_formula("voltage_divider", {"Vin": 12, "R1": 100, "R2": 100}, claimed=6.0)
    assert r4["ok"] and abs(r4["expected"] - 6.0) < 1e-6

    # RC time constant: 1kΩ * 100μF = 0.1 s
    r5 = verify_formula("rc_tau", {"R": 1000, "C": 100e-6}, claimed=0.1)
    assert r5["ok"] and abs(r5["expected"] - 0.1) < 1e-6

    # RC charge at 1*tau = 63.2%
    r6 = verify_formula("rc_charge", {"t": 0.1, "R": 1000, "C": 100e-6}, claimed=63.2, rel_tol=0.01)
    assert r6["ok"] and abs(r6["expected"] - 63.212) < 0.05

    # AC RMS: 10V peak -> 7.071V
    r7 = verify_formula("ac_rms", {"Vpeak": 10}, claimed=7.071, rel_tol=0.005)
    assert r7["ok"] and abs(r7["expected"] - 7.0710678) < 1e-4


def test_formula_whitelist_blocks_arbitrary_input():
    bad = verify_formula("__import__('os').system('echo hi')", {"x": 1})
    assert bad["ok"] is False
    assert bad["whitelisted"] is False


# ---------------------------------------------------------------- 2. Subtitles, OpenCC & Priority
def test_subtitle_priority_and_srt_opencc():
    assert pick_best_subtitle(["en", "zh-CN", "zh-TW"], ["zh"]) == ("zh-TW", False)
    assert pick_best_subtitle(["zh-CN", "en"], ["zh-TW"]) == ("zh-CN", False)
    assert pick_best_subtitle([], ["en", "zh-Hant"]) == ("zh-Hant", True)
    assert extract_youtube_id("https://www.youtube.com/watch?v=zhL1567ebgo&t=12s") == "zhL1567ebgo"

    srt = "1\n00:00:01,000 --> 00:00:05,500\n欧姆定律计算电压与电流\n"
    segs = parse_srt_or_vtt(srt, convert_tw=True)
    assert len(segs) == 1
    assert segs[0]["start_sec"] == 1.0
    assert "歐姆定律" in segs[0]["text_raw"]
    assert "電壓" in segs[0]["text_raw"]
    assert to_traditional_tw("电阻串联") == "電阻串聯"

    md, _ = export_transcript(segs, "md", title="測試")
    assert "00:00:01" in md and "歐姆定律" in md


# ---------------------------------------------------------------- 3. Demo Seed, Preset 48 Chapters, Knowledge & 14 Types
def test_demo_seed_courses_knowledge_and_questions(client: TestClient):
    res = client.post("/api/demo/seed")
    assert res.status_code == 200
    data = res.json()
    assert data["ok"] is True
    assert data["chapters"] >= 48
    course_id = data["course_id"]
    video_id = data["video_id"]

    # Course detail & chapter jump URL (-5s)
    c_res = client.get(f"/api/courses/{course_id}")
    assert c_res.status_code == 200
    chs = c_res.json()["videos"][0]["chapters"]
    assert any(ch["chapter_code"] == "CH-001" for ch in chs)
    ch1 = next(ch for ch in chs if ch["chapter_code"] == "CH-001")
    assert "t=76s" in ch1["jump_url"]  # 81s - 5s = 76s

    # Transcript export (txt/srt/md/json)
    for fmt in ("txt", "srt", "md", "json"):
        exp = client.get(f"/api/videos/{video_id}/transcript/export?format={fmt}")
        assert exp.status_code == 200 and len(exp.text) > 10

    # Knowledge map
    km = client.get(f"/api/knowledge?course_id={course_id}")
    assert km.status_code == 200
    assert len(km.json()["concepts"]) >= 2

    # Question bank covers multiple verified types
    qb = client.get(f"/api/questions?course_id={course_id}")
    assert qb.status_code == 200
    qs = qb.json()["questions"]
    assert len(qs) >= 6
    assert len(qb.json()["question_types"]) == 14


# ---------------------------------------------------------------- 4. Processing Job & OpenAI Cost Gate
def test_job_openai_confirmation_gate_and_local_sync(client: TestClient):
    # Import text subtitle to get a fresh test video
    imp = client.post(
        "/api/videos/import/text",
        json={
            "title": "測試短課程",
            "content": "00:00 歐姆定律為 V = I × R。\n00:10 串聯總電阻為各電阻相加。",
            "format": "txt",
            "convert_simplified": True,
        },
    )
    assert imp.status_code == 200
    vid = imp.json()["video_id"]

    # OpenAI mode without confirmation MUST pause at NEEDS_CONFIRMATION
    j_paid = client.post("/api/jobs/start", json={"video_id": vid, "whisper_mode": "openai", "confirmed_paid": False})
    assert j_paid.status_code == 200
    assert j_paid.json()["status"] == "NEEDS_CONFIRMATION"
    assert j_paid.json()["needs_confirmation"]["estimated_cost_usd"] >= 0

    # Cancel it so it doesn't stay pending
    j_can = client.post(f"/api/jobs/{j_paid.json()['id']}/cancel")
    assert j_can.status_code == 200 and j_can.json()["status"] == "CANCELLED"

    # Local sync pipeline runs end-to-end cleanly
    j_local = client.post(
        "/api/jobs/start",
        json={"video_id": vid, "whisper_mode": "local", "question_mode": "quick", "run_sync": True},
    )
    assert j_local.status_code == 200
    assert j_local.json()["status"] == "DONE"
    assert j_local.json()["progress"] == 1.0


# ---------------------------------------------------------------- 5. Spaced Repetition (1/3/7/14/30d), Mistake Book, Quest, Games, Stats, Settings & Backup
def test_attempt_mistakes_spaced_repetition_and_system(client: TestClient):
    qs = client.get("/api/questions").json()["questions"]
    q = qs[0]

    # Wrong answer puts question into mistake book with 1-day interval
    wrong = client.post(f"/api/questions/{q['id']}/attempt", json={"user_answer": "__WRONG__", "seconds_spent": 5})
    assert wrong.status_code == 200
    assert wrong.json()["is_correct"] is False
    assert wrong.json()["in_mistake_book"] is True
    assert wrong.json()["next_review_days"] == 1

    mistakes = client.get("/api/mistakes").json()
    assert any(m["question_id"] == q["id"] for m in mistakes["mistakes"])
    rev = client.get("/api/review/due")
    assert rev.status_code == 200 and rev.json()["intervals"] == [1, 3, 7, 14, 30]

    # Correct answer advances stage to 3-day interval
    right = client.post(f"/api/questions/{q['id']}/attempt", json={"user_answer": q["correct_answer"], "seconds_spent": 4})
    assert right.status_code == 200
    assert right.json()["is_correct"] is True
    assert right.json()["next_review_days"] == 3

    # Quest map & mini-game catalog
    quest = client.get("/api/quest/map")
    assert quest.status_code == 200 and quest.json()["summary"]["total"] >= 48
    games = client.get("/api/games/catalog")
    assert games.status_code == 200 and len(games.json()["templates"]) >= 5
    first_task = games.json()["tasks"][0]
    gs = client.post("/api/games/sessions", json={"task_id": first_task["id"], "score": 5, "max_score": 5, "passed": True})
    assert gs.status_code == 200
    assert client.get("/api/stats").status_code == 200

    # Simulator API verifier
    sim = client.post("/api/simulators/verify", json={"verifier_key": "ohm_current", "params": {"V": 12, "R": 4}, "claimed": 3})
    assert sim.status_code == 200 and sim.json()["ok"] is True

    # Costs summary & estimate
    assert client.get("/api/costs/summary").status_code == 200
    est = client.post("/api/costs/estimate", json={"duration_minutes": 60, "whisper_mode": "openai", "chapters": 10})
    assert est.status_code == 200 and est.json()["stt_usd"] > 0

    # Settings MUST NEVER leak API keys
    st = client.get("/api/settings")
    assert st.status_code == 200
    txt = st.text.lower()
    assert "sk-" not in txt
    assert "api_key" not in txt

    # Backup export & restore
    bk = client.get("/api/backup/export")
    assert bk.status_code == 200
    rst = client.post("/api/backup/restore", json={"schema_version": 1, "user": {"name": "測試電機工程師"}})
    assert rst.status_code == 200 and rst.json()["restored"] is True
