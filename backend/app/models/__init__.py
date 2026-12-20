"""SQLAlchemy ORM models. Every table has id / created_at / updated_at; most have status,
version and source_hash so cached results can be reused across restarts."""
from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base, utcnow


class TimestampMixin:
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class User(TimestampMixin, Base):
    __tablename__ = "users"
    name: Mapped[str] = mapped_column(String(100), default="學習者")
    xp: Mapped[int] = mapped_column(Integer, default=0)
    level: Mapped[int] = mapped_column(Integer, default=1)
    streak_days: Mapped[int] = mapped_column(Integer, default=0)
    last_active_date: Mapped[str | None] = mapped_column(String(10))
    total_study_seconds: Mapped[int] = mapped_column(Integer, default=0)
    preferences: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class Course(TimestampMixin, Base):
    __tablename__ = "courses"
    title: Mapped[str] = mapped_column(String(300))
    domain: Mapped[str] = mapped_column(String(100), default="general")
    description: Mapped[str] = mapped_column(Text, default="")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))
    vocabulary: Mapped[list[str]] = mapped_column(JSON, default=list)
    videos: Mapped[list["Video"]] = relationship(back_populates="course", cascade="all, delete-orphan")


class Video(TimestampMixin, Base):
    __tablename__ = "videos"
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    source_type: Mapped[str] = mapped_column(String(30))  # youtube | upload_video | upload_audio | subtitle | text | json
    source_url: Mapped[str | None] = mapped_column(Text)
    youtube_id: Mapped[str | None] = mapped_column(String(20), index=True)
    title: Mapped[str] = mapped_column(String(500), default="")
    channel: Mapped[str | None] = mapped_column(String(300))
    duration: Mapped[float | None] = mapped_column(Float)
    description: Mapped[str | None] = mapped_column(Text)
    thumbnail_url: Mapped[str | None] = mapped_column(Text)
    local_media_path: Mapped[str | None] = mapped_column(Text)
    local_audio_path: Mapped[str | None] = mapped_column(Text)
    subtitle_info: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(30), default="PENDING")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))
    course: Mapped[Course] = relationship(back_populates="videos")
    chapters: Mapped[list["Chapter"]] = relationship(
        back_populates="video", cascade="all, delete-orphan", order_by="Chapter.order_index"
    )


class Chapter(TimestampMixin, Base):
    __tablename__ = "chapters"
    __table_args__ = (UniqueConstraint("video_id", "order_index"),)
    video_id: Mapped[int] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), index=True)
    chapter_code: Mapped[str] = mapped_column(String(30))
    order_index: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(300))
    section: Mapped[str | None] = mapped_column(String(100))
    start_sec: Mapped[float] = mapped_column(Float)
    end_sec: Mapped[float] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(30), default="user")  # user|youtube|description|ai_inferred|fixed
    is_teaching: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(30), default="PENDING")
    analysis_status: Mapped[str] = mapped_column(String(30), default="PENDING")
    question_status: Mapped[str] = mapped_column(String(30), default="PENDING")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))
    coverage: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    video: Mapped[Video] = relationship(back_populates="chapters")


class TranscriptSegment(TimestampMixin, Base):
    __tablename__ = "transcript_segments"
    __table_args__ = (Index("ix_seg_video_start", "video_id", "start_sec"),)
    video_id: Mapped[int] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), index=True)
    chapter_id: Mapped[int | None] = mapped_column(ForeignKey("chapters.id", ondelete="SET NULL"), index=True)
    seg_index: Mapped[int] = mapped_column(Integer)
    start_sec: Mapped[float] = mapped_column(Float)
    end_sec: Mapped[float] = mapped_column(Float)
    text_raw: Mapped[str] = mapped_column(Text)
    text_clean: Mapped[str | None] = mapped_column(Text)
    text_edited: Mapped[str | None] = mapped_column(Text)
    terms: Mapped[list[str]] = mapped_column(JSON, default=list)
    uncertain: Mapped[bool] = mapped_column(Boolean, default=False)
    requires_visual_context: Mapped[bool] = mapped_column(Boolean, default=False)
    source: Mapped[str] = mapped_column(String(30), default="subtitle")  # subtitle|local_whisper|openai_whisper|text|demo
    language: Mapped[str | None] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(30), default="RAW")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))


class AudioChunk(TimestampMixin, Base):
    __tablename__ = "audio_chunks"
    __table_args__ = (UniqueConstraint("video_id", "mode", "chunk_index", "cache_key"),)
    video_id: Mapped[int] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), index=True)
    mode: Mapped[str] = mapped_column(String(20))  # local | openai
    chunk_index: Mapped[int] = mapped_column(Integer)
    start_sec: Mapped[float] = mapped_column(Float)
    end_sec: Mapped[float] = mapped_column(Float)
    file_path: Mapped[str | None] = mapped_column(Text)
    file_size: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(30), default="PENDING")  # PENDING|RUNNING|DONE|FAILED|NEEDS_CONFIRMATION
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    raw_result: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    error: Mapped[str | None] = mapped_column(Text)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0)
    cache_key: Mapped[str] = mapped_column(String(80), default="")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))


class Concept(TimestampMixin, Base):
    __tablename__ = "concepts"
    concept_code: Mapped[str] = mapped_column(String(40), index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    chapter_id: Mapped[int | None] = mapped_column(ForeignKey("chapters.id", ondelete="SET NULL"), index=True)
    title_zh: Mapped[str] = mapped_column(String(300))
    title_en: Mapped[str | None] = mapped_column(String(300))
    definition: Mapped[str] = mapped_column(Text, default="")
    physical_meaning: Mapped[str] = mapped_column(Text, default="")
    units: Mapped[list[Any]] = mapped_column(JSON, default=list)
    prerequisites: Mapped[list[str]] = mapped_column(JSON, default=list)
    examples: Mapped[list[Any]] = mapped_column(JSON, default=list)
    misconceptions: Mapped[list[Any]] = mapped_column(JSON, default=list)
    applications: Mapped[list[Any]] = mapped_column(JSON, default=list)
    source_type: Mapped[str] = mapped_column(String(30), default="transcript")  # transcript|material|demo|ai_extension
    source_start: Mapped[float | None] = mapped_column(Float)
    source_end: Mapped[float | None] = mapped_column(Float)
    requires_visual_context: Mapped[bool] = mapped_column(Boolean, default=False)
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    difficulty: Mapped[int] = mapped_column(Integer, default=1)
    review_status: Mapped[str] = mapped_column(String(30), default="AUTO")  # AUTO|NEEDS_REVIEW|CONFIRMED
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))
    formulas: Mapped[list["Formula"]] = relationship(cascade="all, delete-orphan")
    sources: Mapped[list["ConceptSource"]] = relationship(cascade="all, delete-orphan")


class ConceptRelationship(TimestampMixin, Base):
    __tablename__ = "concept_relationships"
    __table_args__ = (UniqueConstraint("from_concept_id", "to_concept_id", "relation"),)
    from_concept_id: Mapped[int] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), index=True)
    to_concept_id: Mapped[int] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), index=True)
    relation: Mapped[str] = mapped_column(String(30), default="prerequisite")
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))


class ConceptSource(TimestampMixin, Base):
    __tablename__ = "concept_sources"
    concept_id: Mapped[int] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), index=True)
    source_kind: Mapped[str] = mapped_column(String(30))  # transcript | material
    segment_ids: Mapped[list[int]] = mapped_column(JSON, default=list)
    start_sec: Mapped[float | None] = mapped_column(Float)
    end_sec: Mapped[float | None] = mapped_column(Float)
    material_id: Mapped[int | None] = mapped_column(ForeignKey("materials.id", ondelete="SET NULL"))
    pdf_page: Mapped[int | None] = mapped_column(Integer)
    printed_page: Mapped[str | None] = mapped_column(String(20))
    figure_id: Mapped[int | None] = mapped_column(ForeignKey("material_figures.id", ondelete="SET NULL"))
    quote: Mapped[str | None] = mapped_column(Text)
    reliability: Mapped[float] = mapped_column(Float, default=0.5)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))


class Formula(TimestampMixin, Base):
    __tablename__ = "formulas"
    concept_id: Mapped[int] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), index=True)
    latex: Mapped[str] = mapped_column(Text)
    variables: Mapped[list[Any]] = mapped_column(JSON, default=list)
    conditions: Mapped[list[Any]] = mapped_column(JSON, default=list)
    verifier_key: Mapped[str | None] = mapped_column(String(60))
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))


class Question(TimestampMixin, Base):
    __tablename__ = "questions"
    question_code: Mapped[str] = mapped_column(String(60), index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    chapter_id: Mapped[int | None] = mapped_column(ForeignKey("chapters.id", ondelete="SET NULL"), index=True)
    question_type: Mapped[str] = mapped_column(String(40))
    difficulty: Mapped[int] = mapped_column(Integer, default=1)
    category: Mapped[str] = mapped_column(String(30), default="basic")  # basic|application|advanced|misconception
    language_mode: Mapped[str] = mapped_column(String(20), default="zh-zh")
    question: Mapped[str] = mapped_column(Text)
    correct_answer: Mapped[str] = mapped_column(Text)
    explanation: Mapped[str] = mapped_column(Text, default="")
    wrong_answer_explanations: Mapped[list[Any]] = mapped_column(JSON, default=list)
    formula: Mapped[str | None] = mapped_column(Text)
    calculation_steps: Mapped[list[str]] = mapped_column(JSON, default=list)
    hint_1: Mapped[str | None] = mapped_column(Text)
    hint_2: Mapped[str | None] = mapped_column(Text)
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # pairs / order items / numeric spec
    source_type: Mapped[str] = mapped_column(String(30), default="transcript")  # transcript|chapter_start|extension|material|demo
    source_start: Mapped[float | None] = mapped_column(Float)
    source_end: Mapped[float | None] = mapped_column(Float)
    validation_status: Mapped[str] = mapped_column(String(30), default="NEEDS_REVIEW")
    validation_report: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False)
    flagged_wrong: Mapped[bool] = mapped_column(Boolean, default=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))
    options: Mapped[list["QuestionOption"]] = relationship(
        cascade="all, delete-orphan", order_by="QuestionOption.order_index"
    )


class QuestionConcept(TimestampMixin, Base):
    __tablename__ = "question_concepts"
    __table_args__ = (UniqueConstraint("question_id", "concept_id"),)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), index=True)
    concept_id: Mapped[int] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), index=True)


class QuestionOption(TimestampMixin, Base):
    __tablename__ = "question_options"
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), index=True)
    order_index: Mapped[int] = mapped_column(Integer)
    label: Mapped[str] = mapped_column(String(5))
    text: Mapped[str] = mapped_column(Text)
    is_correct: Mapped[bool] = mapped_column(Boolean, default=False)


class QuestionSource(TimestampMixin, Base):
    __tablename__ = "question_sources"
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), index=True)
    segment_ids: Mapped[list[int]] = mapped_column(JSON, default=list)
    start_sec: Mapped[float | None] = mapped_column(Float)
    end_sec: Mapped[float | None] = mapped_column(Float)
    time_precision: Mapped[str] = mapped_column(String(30), default="segment")  # segment|chapter_start|none
    material_id: Mapped[int | None] = mapped_column(ForeignKey("materials.id", ondelete="SET NULL"))
    pdf_page: Mapped[int | None] = mapped_column(Integer)


class QuestionAttempt(TimestampMixin, Base):
    __tablename__ = "question_attempts"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), index=True)
    chapter_id: Mapped[int | None] = mapped_column(Integer)
    concept_ids: Mapped[list[int]] = mapped_column(JSON, default=list)
    difficulty: Mapped[int] = mapped_column(Integer, default=1)
    user_answer: Mapped[str] = mapped_column(Text)
    is_correct: Mapped[bool] = mapped_column(Boolean)
    seconds_spent: Mapped[float] = mapped_column(Float, default=0)
    used_hint: Mapped[bool] = mapped_column(Boolean, default=False)
    attempt_number: Mapped[int] = mapped_column(Integer, default=1)
    mode: Mapped[str] = mapped_column(String(30), default="quest")


class GameTemplate(TimestampMixin, Base):
    __tablename__ = "game_templates"
    key: Mapped[str] = mapped_column(String(60), unique=True)
    name_zh: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(30))  # quiz|matching|formula|numeric|scenario|boss|circuit|annotation
    description: Mapped[str] = mapped_column(Text, default="")
    param_schema: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    version: Mapped[int] = mapped_column(Integer, default=1)


class GameTask(TimestampMixin, Base):
    __tablename__ = "game_tasks"
    task_code: Mapped[str] = mapped_column(String(60), index=True)
    template_key: Mapped[str] = mapped_column(String(60), index=True)
    course_id: Mapped[int | None] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    concept_id: Mapped[int | None] = mapped_column(ForeignKey("concepts.id", ondelete="SET NULL"))
    chapter_id: Mapped[int | None] = mapped_column(ForeignKey("chapters.id", ondelete="SET NULL"))
    figure_id: Mapped[int | None] = mapped_column(ForeignKey("material_figures.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(300))
    difficulty: Mapped[int] = mapped_column(Integer, default=1)
    xp_reward: Mapped[int] = mapped_column(Integer, default=50)
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    validation_status: Mapped[str] = mapped_column(String(30), default="NEEDS_REVIEW")
    validation_report: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    source_type: Mapped[str] = mapped_column(String(30), default="demo")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))


class GameSession(TimestampMixin, Base):
    __tablename__ = "game_sessions"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    game_key: Mapped[str] = mapped_column(String(80), index=True)  # template key or level id
    task_id: Mapped[int | None] = mapped_column(ForeignKey("game_tasks.id", ondelete="SET NULL"))
    score: Mapped[float] = mapped_column(Float, default=0)
    stars: Mapped[int] = mapped_column(Integer, default=0)
    xp_earned: Mapped[int] = mapped_column(Integer, default=0)
    completed: Mapped[bool] = mapped_column(Boolean, default=False)
    seconds_spent: Mapped[float] = mapped_column(Float, default=0)
    hints_used: Mapped[int] = mapped_column(Integer, default=0)
    detail: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(30), default="DONE")


class LearningProgress(TimestampMixin, Base):
    __tablename__ = "learning_progress"
    __table_args__ = (UniqueConstraint("user_id", "concept_id"),)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    concept_id: Mapped[int] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    correct: Mapped[int] = mapped_column(Integer, default=0)
    recent: Mapped[list[int]] = mapped_column(JSON, default=list)  # last results 1/0
    mastery: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(30), default="NOT_STARTED")


class ReviewSchedule(TimestampMixin, Base):
    __tablename__ = "review_schedule"
    __table_args__ = (UniqueConstraint("user_id", "question_id"),)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), index=True)
    stage: Mapped[int] = mapped_column(Integer, default=0)
    interval_days: Mapped[int] = mapped_column(Integer, default=1)
    due_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    last_result: Mapped[bool | None] = mapped_column(Boolean)
    wrong_count: Mapped[int] = mapped_column(Integer, default=0)
    correct_streak: Mapped[int] = mapped_column(Integer, default=0)
    in_mistake_book: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")


class Achievement(TimestampMixin, Base):
    __tablename__ = "achievements"
    key: Mapped[str] = mapped_column(String(60), unique=True)
    name_zh: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(Text)
    icon: Mapped[str] = mapped_column(String(40), default="award")
    rule: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class UserAchievement(TimestampMixin, Base):
    __tablename__ = "user_achievements"
    __table_args__ = (UniqueConstraint("user_id", "achievement_id"),)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    achievement_id: Mapped[int] = mapped_column(ForeignKey("achievements.id", ondelete="CASCADE"))


class ProcessingJob(TimestampMixin, Base):
    __tablename__ = "processing_jobs"
    video_id: Mapped[int | None] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), index=True)
    job_type: Mapped[str] = mapped_column(String(40))  # pipeline | analyze_chapter | generate_questions | materials_scan
    status: Mapped[str] = mapped_column(String(30), default="PENDING", index=True)
    current_step: Mapped[str | None] = mapped_column(String(40))
    progress: Mapped[float] = mapped_column(Float, default=0.0)
    message: Mapped[str | None] = mapped_column(Text)
    options: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    error: Mapped[str | None] = mapped_column(Text)
    error_kind: Mapped[str | None] = mapped_column(String(40))
    requested_action: Mapped[str | None] = mapped_column(String(20))  # pause | cancel
    needs_confirmation: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    worker_heartbeat: Mapped[datetime | None] = mapped_column(DateTime)
    started_at: Mapped[datetime | None] = mapped_column(DateTime)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
    version: Mapped[int] = mapped_column(Integer, default=1)
    steps: Mapped[list["ProcessingStep"]] = relationship(
        cascade="all, delete-orphan", order_by="ProcessingStep.order_index"
    )


class ProcessingStep(TimestampMixin, Base):
    __tablename__ = "processing_steps"
    __table_args__ = (UniqueConstraint("job_id", "key"),)
    job_id: Mapped[int] = mapped_column(ForeignKey("processing_jobs.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(40))
    name_zh: Mapped[str] = mapped_column(String(100))
    order_index: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(30), default="PENDING")
    progress: Mapped[float] = mapped_column(Float, default=0.0)
    detail: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    message: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None] = mapped_column(DateTime)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)


class ApiUsage(TimestampMixin, Base):
    __tablename__ = "api_usage"
    provider: Mapped[str] = mapped_column(String(30), index=True)
    category: Mapped[str] = mapped_column(String(40), index=True)  # transcription|analysis|question_generation|validation|vision
    model: Mapped[str] = mapped_column(String(80))
    video_id: Mapped[int | None] = mapped_column(Integer, index=True)
    chapter_id: Mapped[int | None] = mapped_column(Integer)
    concept_id: Mapped[int | None] = mapped_column(Integer)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cache_hit_tokens: Mapped[int] = mapped_column(Integer, default=0)
    audio_seconds: Mapped[float] = mapped_column(Float, default=0)
    cost_usd: Mapped[float] = mapped_column(Float, default=0)
    is_estimate: Mapped[bool] = mapped_column(Boolean, default=False)
    ai_request_id: Mapped[int | None] = mapped_column(Integer)


class AIRequest(TimestampMixin, Base):
    __tablename__ = "ai_requests"
    cache_key: Mapped[str] = mapped_column(String(80), index=True)
    provider: Mapped[str] = mapped_column(String(30))
    model: Mapped[str] = mapped_column(String(80))
    stage: Mapped[str] = mapped_column(String(40))
    prompt_name: Mapped[str] = mapped_column(String(80))
    status: Mapped[str] = mapped_column(String(30), default="PENDING")  # PENDING|SENT|DONE|FAILED|UNCERTAIN
    request_summary: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    response_json: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    error: Mapped[str | None] = mapped_column(Text)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    video_id: Mapped[int | None] = mapped_column(Integer)
    chapter_id: Mapped[int | None] = mapped_column(Integer)


class MediaAsset(TimestampMixin, Base):
    __tablename__ = "media_assets"
    video_id: Mapped[int | None] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), index=True)
    chapter_id: Mapped[int | None] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(30))  # keyframe | screenshot | upload
    file_path: Mapped[str] = mapped_column(Text)
    time_sec: Mapped[float | None] = mapped_column(Float)
    note: Mapped[str | None] = mapped_column(Text)
    formula_latex: Mapped[str | None] = mapped_column(Text)
    circuit_description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    source_hash: Mapped[str | None] = mapped_column(String(80))


class Setting(TimestampMixin, Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(80), unique=True)
    value: Mapped[Any] = mapped_column(JSON)


# --------------------------- Materials (textbooks) ---------------------------
class Material(TimestampMixin, Base):
    __tablename__ = "materials"
    file_path: Mapped[str] = mapped_column(Text)
    file_name: Mapped[str] = mapped_column(String(300))
    file_type: Mapped[str] = mapped_column(String(20))
    sha256: Mapped[str] = mapped_column(String(64), unique=True)
    title: Mapped[str] = mapped_column(String(300))
    domain: Mapped[str] = mapped_column(String(100), default="general")
    page_count: Mapped[int] = mapped_column(Integer, default=0)
    text_pages: Mapped[int] = mapped_column(Integer, default=0)
    ocr_pages: Mapped[int] = mapped_column(Integer, default=0)
    report: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(30), default="PENDING")
    version: Mapped[int] = mapped_column(Integer, default=1)
    source_hash: Mapped[str | None] = mapped_column(String(80))


class MaterialSection(TimestampMixin, Base):
    __tablename__ = "material_sections"
    material_id: Mapped[int] = mapped_column(ForeignKey("materials.id", ondelete="CASCADE"), index=True)
    level: Mapped[int] = mapped_column(Integer, default=1)  # 0 part, 1 chapter, 2 section
    code: Mapped[str] = mapped_column(String(30))
    title: Mapped[str] = mapped_column(String(300))
    start_page: Mapped[int] = mapped_column(Integer)
    end_page: Mapped[int] = mapped_column(Integer)
    printed_page: Mapped[str | None] = mapped_column(String(20))
    video_chapter_title: Mapped[str | None] = mapped_column(String(300))
    video_start_sec: Mapped[float | None] = mapped_column(Float)
    mapping_confidence: Mapped[float | None] = mapped_column(Float)
    stats: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    suitability: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class MaterialPage(TimestampMixin, Base):
    __tablename__ = "material_pages"
    __table_args__ = (UniqueConstraint("material_id", "page_no"),)
    material_id: Mapped[int] = mapped_column(ForeignKey("materials.id", ondelete="CASCADE"), index=True)
    page_no: Mapped[int] = mapped_column(Integer)
    printed_page: Mapped[str | None] = mapped_column(String(20))
    chapter_code: Mapped[str | None] = mapped_column(String(30))
    text: Mapped[str] = mapped_column(Text, default="")
    text_source: Mapped[str] = mapped_column(String(20), default="native")  # native | ocr | none
    headings: Mapped[list[str]] = mapped_column(JSON, default=list)
    terms: Mapped[list[str]] = mapped_column(JSON, default=list)
    example_count: Mapped[int] = mapped_column(Integer, default=0)
    exercise_count: Mapped[int] = mapped_column(Integer, default=0)
    formula_count: Mapped[int] = mapped_column(Integer, default=0)
    figure_count: Mapped[int] = mapped_column(Integer, default=0)


class MaterialFigure(TimestampMixin, Base):
    __tablename__ = "material_figures"
    material_id: Mapped[int] = mapped_column(ForeignKey("materials.id", ondelete="CASCADE"), index=True)
    page_no: Mapped[int] = mapped_column(Integer, index=True)
    figure_index: Mapped[int] = mapped_column(Integer)
    bbox: Mapped[list[float]] = mapped_column(JSON)  # PDF points [x0,y0,x1,y1]
    page_size: Mapped[list[float]] = mapped_column(JSON)
    kind: Mapped[str] = mapped_column(String(30), default="figure")  # circuit | figure | table
    caption: Mapped[str | None] = mapped_column(Text)
    image_path: Mapped[str | None] = mapped_column(Text)
    recognition: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    circuit_json: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    review_status: Mapped[str] = mapped_column(String(30), default="UNCONFIRMED")  # UNCONFIRMED|CONFIRMED|REJECTED
    solver_report: Mapped[dict[str, Any] | None] = mapped_column(JSON)


class FigureAnnotation(TimestampMixin, Base):
    __tablename__ = "figure_annotations"
    figure_id: Mapped[int] = mapped_column(ForeignKey("material_figures.id", ondelete="CASCADE"), index=True)
    task_type: Mapped[str] = mapped_column(String(40))  # select_all | label | polarity | current_direction ...
    prompt: Mapped[str] = mapped_column(Text)
    answer_key: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # relative coordinates
    origin: Mapped[str] = mapped_column(String(30), default="vector_auto")  # vector_auto | manual | ai
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")


class MaterialNote(TimestampMixin, Base):
    __tablename__ = "material_notes"
    material_id: Mapped[int] = mapped_column(ForeignKey("materials.id", ondelete="CASCADE"), index=True)
    page_no: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(20))  # note | bookmark | highlight
    content: Mapped[str] = mapped_column(Text, default="")
    rect: Mapped[list[float] | None] = mapped_column(JSON)  # relative [x0,y0,x1,y1]
    color: Mapped[str | None] = mapped_column(String(20))


class SavedCircuit(TimestampMixin, Base):
    __tablename__ = "circuits"
    name: Mapped[str] = mapped_column(String(200))
    circuit: Mapped[dict[str, Any]] = mapped_column(JSON)
    origin: Mapped[str] = mapped_column(String(30), default="user")  # user | material | level | mission
    figure_id: Mapped[int | None] = mapped_column(ForeignKey("material_figures.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    version: Mapped[int] = mapped_column(Integer, default=1)


class MaterialVideoLink(TimestampMixin, Base):
    __tablename__ = "material_video_links"
    material_section_id: Mapped[int] = mapped_column(ForeignKey("material_sections.id", ondelete="CASCADE"), index=True)
    chapter_id: Mapped[int | None] = mapped_column(ForeignKey("chapters.id", ondelete="CASCADE"))
    preset_chapter_code: Mapped[str | None] = mapped_column(String(30))
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    method: Mapped[str] = mapped_column(String(30), default="title_match")
    review_status: Mapped[str] = mapped_column(String(30), default="UNCONFIRMED")
    discrepancy_note: Mapped[str | None] = mapped_column(Text)
