"""The answer pipeline shared by chat, widget and API: limits → retrieval → generation → citations,
usage and an anonymous retrieval log."""

import re
import time
import uuid
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.models import RetrievalLog, UsageRecord

from . import budget
from .config import active_config
from .llm import NO_ANSWER_TEXT, NO_ANSWER_TOKEN, OpenAIProvider, cost_microcents, estimate_tokens, get_provider
from .retrieval import Hit, retrieve

_MARK = re.compile(r"\[(\d{1,2})\]")


@dataclass
class AnswerResult:
    text: str = ""
    answered: bool = False
    hits: list[Hit] = field(default_factory=list)
    used_markers: list[int] = field(default_factory=list)
    model: str = ""
    provider: str = ""
    blocked: str | None = None
    latency_ms: int = 0


def normalize_question(q: str) -> str:
    q = re.sub(r"[^\wäöüß ]", " ", q.lower())
    return re.sub(r"\s+", " ", q).strip()[:300]


def source_payload(hits: list[Hit]) -> list[dict[str, Any]]:
    return [
        {
            "marker": i,
            "chunk_id": str(h.chunk_id),
            "document_id": str(h.document_id),
            "title": h.title,
            "collection": h.collection,
            "page": h.page,
            "heading": h.heading,
            "quote": h.content[:600],
            "score": round(h.similarity, 3),
        }
        for i, h in enumerate(hits, 1)
    ]


def run_answer(
    db: Session,
    *,
    tenant_id: uuid.UUID,
    question: str,
    user_id: uuid.UUID | None,
    is_demo: bool = False,
    channel: str = "chat",
    history: list[dict[str, str]] | None = None,
    result: AnswerResult,
) -> Iterator[tuple[str, dict[str, Any]]]:
    """Yields SSE-style events; fills `result`. The caller commits."""
    started = time.monotonic()
    cfg = active_config(db, tenant_id)
    model = budget.routed_model(db, tenant_id, "widget" if channel == "widget" else "answer")
    try:
        budget.check(db, tenant_id, user_id, is_demo)
    except budget.BudgetExceeded as e:
        result.blocked = e.code
        result.text = e.message
        yield "error", {"code": e.code, "message": e.message}
        return

    rr = retrieve(db, tenant_id, question, user_id=user_id, config=cfg, public_only=user_id is None)
    result.hits = rr.hits
    provider = get_provider()
    result.provider = provider.name
    result.model = model if provider.name == "openai" else f"stub ({model})"
    yield "sources", {"sources": source_payload(rr.hits) if rr.answerable else []}

    text = ""
    tokens_in = tokens_out = 0
    if rr.answerable:
        parts: list[str] = []
        buffered = ""
        decided = False
        for piece in provider.stream(question, rr.hits, history or [], model):
            parts.append(piece)
            if not decided:
                buffered += piece
                if len(buffered) < len(NO_ANSWER_TOKEN) + 2:
                    continue
                decided = True
                if buffered.strip().startswith(NO_ANSWER_TOKEN):
                    break
                yield "delta", {"text": buffered}
            else:
                yield "delta", {"text": piece}
        text = "".join(parts).strip()
        if not decided and text and not text.startswith(NO_ANSWER_TOKEN):
            yield "delta", {"text": text}
        if isinstance(provider, OpenAIProvider) and provider.last_usage:
            tokens_in, tokens_out = provider.last_usage
        else:
            tokens_in = estimate_tokens(question) + sum(estimate_tokens(h.content) for h in rr.hits) + 180
            tokens_out = estimate_tokens(text)
    answered = bool(text) and not text.startswith(NO_ANSWER_TOKEN)
    if not answered:
        text = NO_ANSWER_TEXT
        yield "delta", {"text": text}
        yield "sources", {"sources": []}
    used = sorted({int(m) for m in _MARK.findall(text) if 0 < int(m) <= len(rr.hits)}) if answered else []
    result.text = text
    result.answered = answered
    result.used_markers = used or ([1] if answered and rr.hits else [])
    result.latency_ms = int((time.monotonic() - started) * 1000)

    db.add(
        UsageRecord(
            tenant_id=tenant_id,
            user_id=user_id,
            channel=channel,
            task="answer",
            model=model,
            provider=provider.name,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            cost_microcents=cost_microcents(model, tokens_in, tokens_out),
            day=datetime.now(UTC).date(),
        )
    )
    db.add(
        RetrievalLog(
            tenant_id=tenant_id,
            channel=channel,
            question=question[:2000],
            normalized=normalize_question(question),
            answered=answered,
            top_score=rr.top_score,
            candidates=rr.candidates,
            latency_ms=result.latency_ms,
            config_version=cfg.version,
            hits=[{"document_id": str(h.document_id), "page": h.page, "score": round(h.similarity, 3)} for h in rr.hits],
        )
    )
