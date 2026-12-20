"""Saved circuits and server-side solving (the Python MNA solver is the reference for the TS twin)."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import SavedCircuit
from ..services import circuit_solver as cs

router = APIRouter(tags=["circuits"])


class CircuitBody(BaseModel):
    circuit: dict[str, Any]
    powered: bool = True


def _check(c: dict[str, Any]) -> None:
    if not isinstance(c.get("components"), list) or not isinstance(c.get("wires"), list):
        raise HTTPException(422, "電路 JSON 格式錯誤")
    if len(c["components"]) > 300 or len(c["wires"]) > 600:
        raise HTTPException(422, "電路過大")


@router.post("/circuits/solve")
def solve(body: CircuitBody) -> dict[str, Any]:
    _check(body.circuit)
    return cs.solve(body.circuit, powered=body.powered).to_dict()


class SaveBody(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    circuit: dict[str, Any]
    origin: str = Field(default="user", pattern="^(user|material|level|mission)$")
    figure_id: int | None = None


@router.get("/circuits")
def list_circuits(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    return [{"id": c.id, "name": c.name, "origin": c.origin, "figure_id": c.figure_id, "updated_at": c.updated_at.isoformat(),
             "components": len(c.circuit.get("components", []))}
            for c in db.scalars(select(SavedCircuit).where(SavedCircuit.status == "ACTIVE").order_by(SavedCircuit.updated_at.desc()))]


@router.get("/circuits/{cid}")
def get_circuit(cid: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    c = db.get(SavedCircuit, cid)
    if not c or c.status != "ACTIVE":
        raise HTTPException(404, "找不到電路")
    return {"id": c.id, "name": c.name, "origin": c.origin, "figure_id": c.figure_id, "circuit": c.circuit}


@router.post("/circuits")
def save_circuit(body: SaveBody, db: Session = Depends(get_db)) -> dict[str, Any]:
    _check(body.circuit)
    c = SavedCircuit(name=body.name, circuit=body.circuit, origin=body.origin, figure_id=body.figure_id)
    db.add(c)
    db.commit()
    return {"id": c.id}


@router.put("/circuits/{cid}")
def update_circuit(cid: int, body: SaveBody, db: Session = Depends(get_db)) -> dict[str, Any]:
    _check(body.circuit)
    c = db.get(SavedCircuit, cid)
    if not c:
        raise HTTPException(404, "找不到電路")
    c.name, c.circuit, c.version = body.name, body.circuit, c.version + 1
    db.commit()
    return {"id": c.id, "version": c.version}


@router.delete("/circuits/{cid}")
def delete_circuit(cid: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    c = db.get(SavedCircuit, cid)
    if c:
        c.status = "DELETED"
        db.commit()
    return {"ok": True}
