"""API tests on a synthetic one-page PDF (no real textbooks, no network, no API keys)."""
from __future__ import annotations

from pathlib import Path

import pymupdf
import pytest
from fastapi.testclient import TestClient


def _make_pdf(path: Path) -> None:
    doc = pymupdf.open()
    page = doc.new_page(width=420, height=595)
    font = pymupdf.Font("cjk")
    page.insert_font(fontname="cjk", fontbuffer=font.buffer)
    page.insert_text((40, 40), "第 1 部 基礎 · 第 2 章 電阻網路", fontname="cjk", fontsize=9)
    page.insert_text((40, 80), "@@ch02@@", fontname="cjk", fontsize=6)
    page.insert_text((40, 100), "第2 章電阻網路", fontname="cjk", fontsize=14)
    page.insert_text((40, 130), "2-1 串聯", fontname="cjk", fontsize=11)
    page.insert_text((40, 150), "電阻（resistor）串聯時電流相同。範例", fontname="cjk", fontsize=10)
    # series loop: battery plates at left, zigzag resistor on top, wires around
    x0, y0, x1, y1 = 100, 220, 260, 320

    def stroke(*pts):  # one path per symbol / wire, like the real textbooks
        sh = page.new_shape()
        sh.draw_polyline(pts)
        sh.finish(color=(0, 0, 0), width=1, closePath=False)
        sh.commit()

    stroke((x0, y0), (150, y0))
    stroke((150, y0), (153, y0 - 5), (159, y0 + 5), (165, y0 - 5), (171, y0 + 5), (177, y0 - 5), (183, y0 + 5), (186, y0))
    stroke((186, y0), (x1, y0), (x1, y1), (x0, y1), (x0, 274))
    stroke((x0, 266), (x0, y0))
    stroke((88, 266), (112, 266))  # long plate (+)
    stroke((94, 274), (106, 274))  # short plate (−)
    page.insert_text((160, y0 - 10), "10 Ω", fontname="cjk", fontsize=8)
    page.insert_text((60, 272), "20 V", fontname="cjk", fontsize=8)
    doc.save(path)


@pytest.fixture()
def client(tmp_path, monkeypatch):
    matdir = tmp_path / "materials"
    matdir.mkdir()
    _make_pdf(matdir / "測試講義.pdf")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 't.db').as_posix()}")
    monkeypatch.setenv("MATERIALS_DIRS", str(matdir))
    from app import config, database

    config.get_settings.cache_clear()
    monkeypatch.setattr(config.Settings, "data_dir", property(lambda self: tmp_path / "data"))
    database.configure(config.get_settings().resolved_database_url)
    from app.main import create_app

    return TestClient(create_app())


def test_health(client):
    assert client.get("/api/health").json()["status"] == "ok"


def test_diagnostics_never_returns_keys(client, monkeypatch):
    body = client.get("/api/system/diagnostics").text
    assert "sk-" not in body
    assert "deepseek_configured" in body


def test_scan_reader_and_figure_flow(client):
    import time

    assert client.post("/api/materials/scan", json={"force": True}).json()["started"]
    for _ in range(200):
        st = client.get("/api/materials/scan/status").json()
        if not st["running"]:
            break
        time.sleep(0.1)
    assert st["error"] is None, st
    rep = client.get("/api/materials/report").json()
    assert len(rep) == 1 and rep[0]["page_count"] == 1
    mid = rep[0]["id"]
    ch = rep[0]["chapters"][0]
    assert ch["code"] == "ch02" and ch["title"] == "電阻網路"

    page = client.get(f"/api/materials/{mid}/pages/1").json()
    assert "電阻（resistor）" in page["terms"]
    assert client.get(f"/api/materials/{mid}/pages/1/image").headers["content-type"] == "image/png"
    assert client.get(f"/api/materials/{mid}/search", params={"q": "串聯"}).json()[0]["page_no"] == 1

    figs = client.get(f"/api/materials/{mid}/figures").json()
    assert figs, "series figure should be recognised"
    fid = figs[0]["id"]
    det = client.get(f"/api/figures/{fid}").json()
    assert det["review_status"] == "UNCONFIRMED"
    assert det["source"]["file_name"] == "測試講義.pdf" and det["source"]["pdf_page"] == 1
    types = sorted(c["type"] for c in det["circuit"]["components"] if c["type"] in ("battery", "resistor"))
    assert types == ["battery", "resistor"]
    assert det["solver_report"]["status"] == "ok"
    res = client.post("/api/circuits/solve", json={"circuit": det["circuit"]}).json()
    r = next(c for c in det["circuit"]["components"] if c["type"] == "resistor")
    assert abs(abs(res["components"][r["id"]]["current"]) - 2.0) < 1e-6

    # editing resets review; confirming requires a solvable circuit
    broken = dict(det["circuit"], wires=[])
    assert client.put(f"/api/figures/{fid}/circuit", json={"circuit": broken}).json()["review_status"] == "UNCONFIRMED"
    client.put(f"/api/figures/{fid}/circuit", json={"circuit": det["circuit"]})
    assert client.post(f"/api/figures/{fid}/review", json={"status": "CONFIRMED"}).json()["review_status"] == "CONFIRMED"

    # unverified annotation candidates exist; manual keys can be added and verified
    anns = det["annotations"]
    assert anns and all(not a["verified"] for a in anns)
    a = client.post(f"/api/figures/{fid}/annotations", json={"task_type": "point", "prompt": "點出正極",
                                                             "answer_key": {"points": [[0.1, 0.5]], "radius": 0.05}}).json()
    assert client.post(f"/api/annotations/{a['id']}/verify", json={"verified": True}).json()["verified"] is True


def test_figure_image_path_traversal_blocked(client):
    from app.database import SessionLocal
    from app.models import Material, MaterialFigure

    db = SessionLocal()
    m = Material(file_path="x", file_name="x.pdf", file_type="pdf", sha256="0" * 64, title="x")
    db.add(m)
    db.flush()
    f = MaterialFigure(material_id=m.id, page_no=1, figure_index=1, bbox=[0, 0, 1, 1], page_size=[1, 1],
                       image_path=str(Path(__file__).resolve()))
    db.add(f)
    db.commit()
    assert client.get(f"/api/figures/{f.id}/image").status_code == 404
    db.close()


def test_progress_xp_not_farmable(client):
    body = {"game_key": "L01", "completed": True, "stars": 3, "xp": 50, "seconds_spent": 30, "hints_used": 0}
    assert client.post("/api/game-sessions", json=body).json()["xp_earned"] == 50
    assert client.post("/api/game-sessions", json=body).json()["xp_earned"] == 0
    p = client.get("/api/progress").json()
    assert p["games"]["L01"]["best_stars"] == 3 and p["user"]["xp"] == 50
