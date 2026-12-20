"""Automated tests for Engineering Learning Lab + Cloud/Local Capacity endpoints."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


def test_device_editor_dag_validation_and_crud(client: TestClient):
    # 1. Cycle must be rejected with 400
    cyclic_payload = {
        "device_key": "test_cycle_dev",
        "name_zh": "循環錯誤測試",
        "name_en": "Cyclic Test",
        "category": "custom",
        "definition": {
            "id": "test_cycle_dev",
            "parts": [
                {"id": "p1", "blockedBy": ["p2"]},
                {"id": "p2", "blockedBy": ["p1"]},
            ],
        },
    }
    r_bad = client.post("/api/engineering/devices", json=cyclic_payload)
    assert r_bad.status_code == 400

    # 2. Valid DAG succeeds, persists, and cleans up
    valid_payload = {
        "device_key": "test_valid_dc_motor",
        "name_zh": "測試直流馬達",
        "name_en": "Test DC Motor",
        "category": "custom",
        "definition": {
            "id": "test_valid_dc_motor",
            "nameZh": "測試直流馬達",
            "parts": [
                {"id": "screw_1", "blockedBy": []},
                {"id": "cap", "blockedBy": ["screw_1"]},
            ],
        },
    }
    r_ok = client.post("/api/engineering/devices", json=valid_payload)
    assert r_ok.status_code == 200
    assert r_ok.json()["device_key"] == "test_valid_dc_motor"

    r_list = client.get("/api/engineering/devices")
    assert r_list.status_code == 200
    assert any(d["device_key"] == "test_valid_dc_motor" for d in r_list.json()["devices"])

    r_del = client.delete("/api/engineering/devices/test_valid_dc_motor")
    assert r_del.status_code == 200


def test_assembly_state_persistence(client: TestClient):
    r_put = client.put(
        "/api/engineering/states/desktop_pc",
        json={
            "mission_key": "PC-01",
            "part_states": {"side_panel": {"installed": False}},
            "tray_order": ["side_panel"],
            "operation_history": [],
            "exploded_ratio": 0.25,
        },
    )
    assert r_put.status_code == 200

    r_get = client.get("/api/engineering/states/desktop_pc?mission_key=PC-01")
    assert r_get.status_code == 200
    assert r_get.json()["found"] is True
    assert r_get.json()["tray_order"] == ["side_panel"]


def test_ai_mission_generator_and_strict_schema(client: TestClient):
    # Invalid mission_type rejected
    r_bad = client.post(
        "/api/engineering/missions/generate",
        json={"device_key": "desktop_pc", "mission_type": "EXEC_ARBITRARY_CODE", "difficulty": 2},
    )
    assert r_bad.status_code == 400

    # Valid structured JSON mission created
    r_ok = client.post(
        "/api/engineering/missions/generate",
        json={
            "device_key": "desktop_pc",
            "mission_type": "REPLACE_PART",
            "target_part_id": "ram_a",
            "target_part_name": "DDR4 記憶體模組",
            "difficulty": 2,
        },
    )
    assert r_ok.status_code == 200
    mission = r_ok.json()["mission"]
    assert mission["mission_type"] == "REPLACE_PART"
    assert len(mission["success_conditions"]) == 1


def test_fault_diagnosis_and_skills_radar_and_materials_catalog(client: TestClient):
    r_diag = client.post(
        "/api/engineering/diagnosis/submit",
        json={
            "case_id": "A",
            "device_key": "desktop_pc",
            "diagnosed_correctly": True,
            "repaired_successfully": True,
            "score": 95,
            "safety_ok": True,
            "measurements_taken": 3,
            "unnecessary_removals": 0,
        },
    )
    assert r_diag.status_code == 200

    r_skills = client.get("/api/engineering/skills")
    assert r_skills.status_code == 200
    assert len(r_skills.json()["axes"]) == 10

    r_mat = client.get("/api/engineering/materials/catalog")
    assert r_mat.status_code == 200
    assert len(r_mat.json()["categories"]) == 14


def test_cloud_status_no_secret_leak_and_analysis_json_roundtrip(client: TestClient):
    r_status = client.get("/api/engineering/cloud/status")
    assert r_status.status_code == 200
    data = r_status.json()
    assert data["app_mode"] in ("local", "cloud")
    assert data["streamlit_ready"] is True
    assert "supabase_key" not in data
    assert "google_drive_api_key" not in data

    r_exp = client.get("/api/engineering/export/analysis-json")
    assert r_exp.status_code == 200
    bundle = r_exp.json()
    assert bundle["schema"] == "engineering-lab-analysis-v1"

    r_imp = client.post("/api/engineering/import/analysis-json", json=bundle)
    assert r_imp.status_code == 200
    assert r_imp.json()["ok"] is True

    r_gd = client.post(
        "/api/engineering/cloud/gdrive/import",
        json={"source": "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing"},
    )
    assert r_gd.status_code == 200
    assert r_gd.json()["file_id"] == "1AbCdEfGhIjKlMnOpQrStUvWxYz"
