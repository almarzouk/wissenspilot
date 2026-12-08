"""Golden question sets, evaluation runs and versioned retrieval configuration."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

from .base import IdMixin, TimestampMixin


class ConfigVersion(IdMixin, TimestampMixin, Base):
    __tablename__ = "config_versions"
    __table_args__ = (UniqueConstraint("tenant_id", "version", name="uq_config_version"),)
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    chunk_size: Mapped[int] = mapped_column(Integer, default=160)  # words
    chunk_overlap: Mapped[int] = mapped_column(Integer, default=30)
    top_k: Mapped[int] = mapped_column(Integer, default=5)
    min_score: Mapped[float] = mapped_column(Float, default=0.48)
    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft|evaluating|rejected|active|retired
    note: Mapped[str] = mapped_column(String(300), default="")
    decision: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    activated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class EvalSet(IdMixin, TimestampMixin, Base):
    __tablename__ = "eval_sets"
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(String(500), default="")
    max_regression: Mapped[float] = mapped_column(Float, default=0.05)  # allowed drop in hit rate


class EvalQuestion(IdMixin, TimestampMixin, Base):
    __tablename__ = "eval_questions"
    eval_set_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("eval_sets.id", ondelete="CASCADE"), index=True)
    question: Mapped[str] = mapped_column(Text)
    expected_answer: Mapped[str] = mapped_column(Text, default="")
    expected_document_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))
    expect_no_answer: Mapped[bool] = mapped_column(Boolean, default=False)


class EvalRun(IdMixin, TimestampMixin, Base):
    __tablename__ = "eval_runs"
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    eval_set_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("eval_sets.id", ondelete="CASCADE"), index=True)
    config_version_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("config_versions.id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(20), default="queued")  # queued | running | done | failed
    hit_rate: Mapped[float | None] = mapped_column(Float)
    mrr: Mapped[float | None] = mapped_column(Float)
    groundedness: Mapped[float | None] = mapped_column(Float)
    no_answer_accuracy: Mapped[float | None] = mapped_column(Float)
    question_count: Mapped[int] = mapped_column(Integer, default=0)
    triggered_by: Mapped[str] = mapped_column(String(40), default="manual")  # manual | config_change | seed
    started_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    error: Mapped[str] = mapped_column(Text, default="")


class EvalResult(IdMixin, Base):
    __tablename__ = "eval_results"
    run_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("eval_runs.id", ondelete="CASCADE"), index=True)
    question_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("eval_questions.id", ondelete="CASCADE"))
    hit: Mapped[bool] = mapped_column(Boolean)
    rank: Mapped[int | None] = mapped_column(Integer)
    answered: Mapped[bool] = mapped_column(Boolean)
    grounded: Mapped[bool] = mapped_column(Boolean)
    top_score: Mapped[float] = mapped_column(Float, default=0)
    retrieved: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
