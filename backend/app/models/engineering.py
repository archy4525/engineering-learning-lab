"""Additive SQLAlchemy tables for Engineering Learning Lab (never drops/alters existing tables)."""
from __future__ import annotations

from typing import Any

from sqlalchemy import JSON, Boolean, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ..database import Base
from . import TimestampMixin


class EngineeringDevice(TimestampMixin, Base):
    __tablename__ = "devices"
    device_key: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    name_zh: Mapped[str] = mapped_column(String(160))
    name_en: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(60), default="computer")
    status: Mapped[str] = mapped_column(String(30), default="READY")  # READY | CUSTOM | PLANNED
    is_custom: Mapped[bool] = mapped_column(Boolean, default=True)
    definition: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class DeviceAssemblyState(TimestampMixin, Base):
    __tablename__ = "device_states"
    __table_args__ = (UniqueConstraint("user_id", "device_key", "mission_key"),)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    device_key: Mapped[str] = mapped_column(String(80), index=True)
    mission_key: Mapped[str] = mapped_column(String(80), default="free")
    part_states: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    tray_order: Mapped[list[str]] = mapped_column(JSON, default=list)
    operation_history: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    exploded_ratio: Mapped[float] = mapped_column(Float, default=0.0)


class EngineeringMission(TimestampMixin, Base):
    __tablename__ = "missions"
    mission_code: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    device_key: Mapped[str] = mapped_column(String(80), index=True)
    title: Mapped[str] = mapped_column(String(200))
    mission_type: Mapped[str] = mapped_column(String(60), index=True)
    difficulty: Mapped[int] = mapped_column(Integer, default=1)
    xp_reward: Mapped[int] = mapped_column(Integer, default=100)
    validation_status: Mapped[str] = mapped_column(String(30), default="VERIFIED")
    is_ai_generated: Mapped[bool] = mapped_column(Boolean, default=False)
    definition: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class MissionAttempt(TimestampMixin, Base):
    __tablename__ = "mission_attempts"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    mission_code: Mapped[str] = mapped_column(String(80), index=True)
    device_key: Mapped[str] = mapped_column(String(80), index=True)
    mode: Mapped[str] = mapped_column(String(30), default="teach")  # teach | challenge | exam | free
    completed: Mapped[bool] = mapped_column(Boolean, default=False)
    score: Mapped[int] = mapped_column(Integer, default=0)
    stars: Mapped[int] = mapped_column(Integer, default=0)
    xp_earned: Mapped[int] = mapped_column(Integer, default=0)
    errors_count: Mapped[int] = mapped_column(Integer, default=0)
    hints_used: Mapped[int] = mapped_column(Integer, default=0)
    seconds_spent: Mapped[float] = mapped_column(Float, default=0.0)
    detail: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class FaultDiagnosisRecord(TimestampMixin, Base):
    __tablename__ = "fault_diagnosis_records"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    case_id: Mapped[str] = mapped_column(String(60), index=True)
    device_key: Mapped[str] = mapped_column(String(80))
    diagnosed_correctly: Mapped[bool] = mapped_column(Boolean, default=False)
    repaired_successfully: Mapped[bool] = mapped_column(Boolean, default=False)
    score: Mapped[int] = mapped_column(Integer, default=0)
    safety_ok: Mapped[bool] = mapped_column(Boolean, default=True)
    measurements_taken: Mapped[int] = mapped_column(Integer, default=0)
    unnecessary_removals: Mapped[int] = mapped_column(Integer, default=0)
    seconds_spent: Mapped[float] = mapped_column(Float, default=0.0)
    xp_earned: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str | None] = mapped_column(Text)


class PracticalSkill(TimestampMixin, Base):
    __tablename__ = "practical_skills"
    __table_args__ = (UniqueConstraint("user_id", "skill_key"),)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    skill_key: Mapped[str] = mapped_column(String(60), index=True)
    score: Mapped[float] = mapped_column(Float, default=0.0)  # 0..100
    events: Mapped[int] = mapped_column(Integer, default=0)
