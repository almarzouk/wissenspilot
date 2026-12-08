"""Conversations, messages, citations, feedback and retrieval logs."""

import uuid
from typing import Any

from sqlalchemy import Boolean, Float, ForeignKey, Integer, SmallInteger, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

from .base import IdMixin, TimestampMixin


class Conversation(IdMixin, TimestampMixin, Base):
    __tablename__ = "conversations"
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200), default="Neue Unterhaltung")


class Message(IdMixin, TimestampMixin, Base):
    __tablename__ = "messages"
    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(20))  # user | assistant
    content: Mapped[str] = mapped_column(Text)
    answered: Mapped[bool] = mapped_column(Boolean, default=True)  # False = "keine Antwort in den Quellen"
    blocked_reason: Mapped[str | None] = mapped_column(String(40))  # budget | demo_limit
    model: Mapped[str] = mapped_column(String(80), default="")
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)


class Citation(IdMixin, Base):
    __tablename__ = "citations"
    message_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("messages.id", ondelete="CASCADE"), index=True)
    chunk_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("chunks.id", ondelete="SET NULL"))
    document_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))
    marker: Mapped[int] = mapped_column(SmallInteger)  # [1], [2] ...
    document_title: Mapped[str] = mapped_column(String(300))
    page: Mapped[int] = mapped_column(Integer, default=1)
    quote: Mapped[str] = mapped_column(Text)
    score: Mapped[float] = mapped_column(Float, default=0)


class Feedback(IdMixin, TimestampMixin, Base):
    __tablename__ = "feedback"
    message_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("messages.id", ondelete="CASCADE"), unique=True)
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    rating: Mapped[int] = mapped_column(SmallInteger)  # 1 | -1
    reason: Mapped[str] = mapped_column(String(40), default="")
    comment: Mapped[str] = mapped_column(String(1000), default="")


class RetrievalLog(IdMixin, TimestampMixin, Base):
    """Anonymous by design: no user id, only tenant and channel, for analytics without person linking."""

    __tablename__ = "retrieval_logs"
    tenant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    channel: Mapped[str] = mapped_column(String(20))  # chat | widget | api | eval
    question: Mapped[str] = mapped_column(Text)
    normalized: Mapped[str] = mapped_column(String(300), index=True)
    answered: Mapped[bool] = mapped_column(Boolean)
    top_score: Mapped[float] = mapped_column(Float, default=0)
    candidates: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    config_version: Mapped[int] = mapped_column(Integer, default=1)
    hits: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
