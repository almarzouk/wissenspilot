"""Website widget, handover to a human agent, canned replies and knowledge articles."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

from .base import IdMixin, TimestampMixin


class Widget(IdMixin, TimestampMixin, Base):
    __tablename__ = "widgets"
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    public_key: Mapped[str] = mapped_column(String(40), unique=True)
    greeting: Mapped[str] = mapped_column(String(500))
    accent_color: Mapped[str] = mapped_column(String(9), default="#1d4ed8")
    allowed_origins: Mapped[list[str]] = mapped_column(JSONB, default=list)
    rate_per_minute: Mapped[int] = mapped_column(Integer, default=8)
    daily_message_cap: Mapped[int] = mapped_column(Integer, default=300)
    handover_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)


class WidgetSession(IdMixin, TimestampMixin, Base):
    __tablename__ = "widget_sessions"
    widget_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("widgets.id", ondelete="CASCADE"), index=True)
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    visitor_label: Mapped[str] = mapped_column(String(60))  # e.g. "Besucher 4F2A", no personal data
    page_url: Mapped[str] = mapped_column(String(500), default="")
    last_activity_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class WidgetMessage(IdMixin, TimestampMixin, Base):
    __tablename__ = "widget_messages"
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("widget_sessions.id", ondelete="CASCADE"), index=True)
    sender: Mapped[str] = mapped_column(String(20))  # visitor | bot | agent | system
    content: Mapped[str] = mapped_column(Text)
    citations: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    answered: Mapped[bool] = mapped_column(Boolean, default=True)
    agent_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class Handover(IdMixin, TimestampMixin, Base):
    __tablename__ = "handovers"
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("widget_sessions.id", ondelete="CASCADE"), unique=True)
    status: Mapped[str] = mapped_column(String(20), default="open")  # open | claimed | closed
    topic: Mapped[str] = mapped_column(String(300))
    contact_name: Mapped[str] = mapped_column(String(120), default="")
    contact_email: Mapped[str] = mapped_column(String(254), default="")
    claimed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CannedReply(IdMixin, TimestampMixin, Base):
    __tablename__ = "canned_replies"
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    shortcut: Mapped[str] = mapped_column(String(30), default="")


class KnowledgeArticle(IdMixin, TimestampMixin, Base):
    """Drafted from a recurring question; publishing turns it into an indexed document."""

    __tablename__ = "knowledge_articles"
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft | published
    collection_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("collections.id", ondelete="SET NULL"))
    document_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))
    handover_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("handovers.id", ondelete="SET NULL"))
    author_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
