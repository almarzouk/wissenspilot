"""Usage, budgets, model routing, audit trail, retention and app state."""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

from .base import IdMixin, TimestampMixin, now


class UsageRecord(IdMixin, TimestampMixin, Base):
    __tablename__ = "usage_records"
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    channel: Mapped[str] = mapped_column(String(20))  # chat | widget | api | eval
    task: Mapped[str] = mapped_column(String(30), default="answer")
    model: Mapped[str] = mapped_column(String(80))
    provider: Mapped[str] = mapped_column(String(20))  # stub | openai
    tokens_in: Mapped[int] = mapped_column(Integer, default=0)
    tokens_out: Mapped[int] = mapped_column(Integer, default=0)
    cost_microcents: Mapped[int] = mapped_column(Integer, default=0)  # 1/10000 cent, estimated for stub
    day: Mapped[date] = mapped_column(Date, index=True)


class Budget(IdMixin, TimestampMixin, Base):
    __tablename__ = "budgets"
    __table_args__ = (UniqueConstraint("tenant_id", name="uq_budget_tenant"),)
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"))
    monthly_limit_cents: Mapped[int] = mapped_column(Integer, default=5000)
    per_user_daily_questions: Mapped[int] = mapped_column(Integer, default=100)
    alert_threshold: Mapped[int] = mapped_column(Integer, default=80)  # percent


class ModelRoute(IdMixin, TimestampMixin, Base):
    __tablename__ = "model_routes"
    __table_args__ = (UniqueConstraint("tenant_id", "task", name="uq_model_route"),)
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"))
    task: Mapped[str] = mapped_column(String(30))  # answer | widget | article_draft
    model: Mapped[str] = mapped_column(String(80))


class AuditEvent(IdMixin, Base):
    __tablename__ = "audit_events"
    tenant_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    actor_label: Mapped[str] = mapped_column(String(200), default="")
    action: Mapped[str] = mapped_column(String(60), index=True)
    target_type: Mapped[str] = mapped_column(String(40), default="")
    target_id: Mapped[str] = mapped_column(String(64), default="")
    target_label: Mapped[str] = mapped_column(String(300), default="")
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    ip_masked: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)


class RetentionPolicy(IdMixin, TimestampMixin, Base):
    __tablename__ = "retention_policies"
    __table_args__ = (UniqueConstraint("tenant_id", name="uq_retention_tenant"),)
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"))
    conversation_days: Mapped[int] = mapped_column(Integer, default=90)
    widget_days: Mapped[int] = mapped_column(Integer, default=30)
    retrieval_log_days: Mapped[int] = mapped_column(Integer, default=180)
    audit_days: Mapped[int] = mapped_column(Integer, default=365)


class AppState(Base):
    __tablename__ = "app_state"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[str] = mapped_column(String(300))
