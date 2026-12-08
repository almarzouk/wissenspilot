"""Assistant: conversations with streamed, cited answers; feedback; source preview; DSGVO export."""

import json
import uuid
from collections.abc import Iterator
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.db import _factory, get_db
from app.core.deps import ANY_USER, Principal
from app.core.errors import AppError, not_found
from app.models import (
    Chunk,
    Citation,
    Conversation,
    Document,
    DocumentVersion,
    Feedback,
    Message,
    User,
)
from app.schemas.common import ORM, Ok, Page, PageParams, paginate
from app.services.answer import AnswerResult, run_answer
from app.services.audit import audit
from app.services.permissions import can_read_document
from app.services.retrieval import retrieve

router = APIRouter(prefix="/api/v1", tags=["chat"])


class ConversationOut(ORM):
    id: uuid.UUID
    title: str
    created_at: datetime
    message_count: int = 0
    last_message_at: datetime | None = None


class CitationOut(ORM):
    id: uuid.UUID
    marker: int
    document_id: uuid.UUID | None
    document_title: str
    page: int
    quote: str
    score: float


class MessageOut(ORM):
    id: uuid.UUID
    role: str
    content: str
    answered: bool
    blocked_reason: str | None
    model: str
    created_at: datetime
    citations: list[CitationOut] = []  # noqa: RUF012 - pydantic copies defaults
    feedback: int | None = None


class ConversationDetail(ConversationOut):
    messages: list[MessageOut]


class AskIn(BaseModel):
    question: str = Field(min_length=2, max_length=1000)


class TitleIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class FeedbackIn(BaseModel):
    rating: Literal[1, -1]
    reason: Literal["", "falsch", "unvollstaendig", "quelle_fehlt", "veraltet", "hilfreich"] = ""
    comment: str = Field("", max_length=1000)


class PreviewOut(BaseModel):
    document_id: uuid.UUID
    title: str
    page: int
    page_count: int
    heading: str
    text: str
    highlight_start: int
    highlight_end: int
    can_download: bool


class SearchHit(BaseModel):
    document_id: uuid.UUID
    title: str
    collection: str
    page: int
    heading: str
    snippet: str
    score: float


class AskOut(BaseModel):
    answer: str
    answered: bool
    sources: list[dict[str, Any]]


def _conversation(db: Session, p: Principal, cid: uuid.UUID) -> Conversation:
    c = db.get(Conversation, cid)
    if c is None or c.user_id != p.id:
        raise not_found("Unterhaltung")
    return c


@router.get("/conversations", response_model=Page[ConversationOut])
def list_conversations(pp: PageParams = Depends(), db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> dict:
    last = func.max(Message.created_at)
    stmt = (
        select(Conversation, func.count(Message.id), last)
        .outerjoin(Message, Message.conversation_id == Conversation.id)
        .where(Conversation.user_id == p.id)
        .group_by(Conversation.id)
        .order_by(func.coalesce(last, Conversation.created_at).desc())
    )
    if pp.q:
        stmt = stmt.where(func.lower(Conversation.title).like(f"%{pp.q.lower()}%"))

    def m(r: Any) -> ConversationOut:
        o = ConversationOut.model_validate(r[0])
        o.message_count, o.last_message_at = r[1], r[2]
        return o

    return paginate(db, stmt, pp, mapper=m)


@router.post("/conversations", response_model=ConversationOut, status_code=201)
def create_conversation(db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> Conversation:
    c = Conversation(tenant_id=p.tenant_id, user_id=p.id)
    db.add(c)
    db.commit()
    return c


def _messages(db: Session, conv: Conversation) -> list[MessageOut]:
    msgs = db.scalars(select(Message).where(Message.conversation_id == conv.id).order_by(Message.created_at)).all()
    ids = [m.id for m in msgs]
    cits: dict[uuid.UUID, list[Citation]] = {}
    for c in db.scalars(select(Citation).where(Citation.message_id.in_(ids)).order_by(Citation.marker)).all() if ids else []:
        cits.setdefault(c.message_id, []).append(c)
    fb = dict(db.execute(select(Feedback.message_id, Feedback.rating).where(Feedback.message_id.in_(ids))).all()) if ids else {}
    out = []
    for m in msgs:
        o = MessageOut.model_validate(m)
        o.citations = [CitationOut.model_validate(c) for c in cits.get(m.id, [])]
        o.feedback = fb.get(m.id)
        out.append(o)
    return out


@router.get("/conversations/{cid}", response_model=ConversationDetail)
def get_conversation(cid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> ConversationDetail:
    c = _conversation(db, p, cid)
    msgs = _messages(db, c)
    return ConversationDetail(**ConversationOut.model_validate(c).model_dump(), messages=msgs)


@router.patch("/conversations/{cid}", response_model=ConversationOut)
def rename_conversation(cid: uuid.UUID, body: TitleIn, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> Conversation:
    c = _conversation(db, p, cid)
    c.title = body.title
    db.commit()
    return c


@router.delete("/conversations/{cid}", response_model=Ok)
def delete_conversation(cid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> Ok:
    c = _conversation(db, p, cid)
    db.delete(c)
    db.commit()
    return Ok()


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, default=str)}\n\n"


def persist_assistant(db: Session, conv_id: uuid.UUID, res: AnswerResult) -> Message:
    msg = Message(
        conversation_id=conv_id,
        role="assistant",
        content=res.text,
        answered=res.answered,
        blocked_reason=res.blocked,
        model=res.model,
        latency_ms=res.latency_ms,
    )
    db.add(msg)
    db.flush()
    for marker in res.used_markers:
        h = res.hits[marker - 1]
        db.add(
            Citation(
                message_id=msg.id,
                chunk_id=h.chunk_id,
                document_id=h.document_id,
                marker=marker,
                document_title=h.title,
                page=h.page,
                quote=h.content[:1200],
                score=h.similarity,
            )
        )
    return msg


@router.post("/conversations/{cid}/messages", responses={200: {"content": {"text/event-stream": {}}}})
def ask(cid: uuid.UUID, body: AskIn, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> StreamingResponse:
    """Streams Server-Sent Events: `sources`, `delta`*, then `done` (or `error`)."""
    conv = _conversation(db, p, cid)
    user_id, tenant_id, is_demo, conv_id = p.id, p.tenant_id, p.user.is_demo, conv.id
    history = [
        {"role": m.role, "content": m.content}
        for m in db.scalars(select(Message).where(Message.conversation_id == conv.id).order_by(Message.created_at.desc()).limit(4)).all()
    ][::-1]
    question = body.question.strip()

    def gen() -> Iterator[str]:
        s = _factory()()
        try:
            c = s.get(Conversation, conv_id)
            assert c is not None
            s.add(Message(conversation_id=conv_id, role="user", content=question))
            if c.title == "Neue Unterhaltung":
                c.title = question[:80] + ("…" if len(question) > 80 else "")
            s.flush()
            res = AnswerResult()
            for event, data in run_answer(
                s, tenant_id=tenant_id, question=question, user_id=user_id, is_demo=is_demo, channel="chat", history=history, result=res
            ):
                yield _sse(event, data)
            msg = persist_assistant(s, conv_id, res)
            s.commit()
            yield _sse(
                "done",
                {
                    "message_id": str(msg.id),
                    "answered": res.answered,
                    "used": res.used_markers,
                    "model": res.model,
                    "blocked": res.blocked,
                    "title": c.title,
                },
            )
        except Exception:
            s.rollback()
            yield _sse("error", {"code": "internal", "message": "Die Antwort konnte nicht erzeugt werden. Bitte erneut versuchen."})
            raise
        finally:
            s.close()

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.post("/messages/{mid}/feedback", response_model=Ok)
def feedback(mid: uuid.UUID, body: FeedbackIn, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> Ok:
    m = db.get(Message, mid)
    if m is None or m.role != "assistant":
        raise not_found("Antwort")
    _conversation(db, p, m.conversation_id)
    fb = db.scalar(select(Feedback).where(Feedback.message_id == m.id))
    if fb is None:
        fb = Feedback(message_id=m.id, tenant_id=p.tenant_id, rating=body.rating)
        db.add(fb)
    fb.rating, fb.reason, fb.comment = body.rating, body.reason, body.comment
    db.commit()
    return Ok()


@router.get("/citations/{cid}/preview", response_model=PreviewOut)
def citation_preview(cid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> PreviewOut:
    cit = db.get(Citation, cid)
    if cit is None or cit.document_id is None:
        raise not_found("Quelle")
    msg = db.get(Message, cit.message_id)
    assert msg is not None
    _conversation(db, p, msg.conversation_id)
    doc = db.get(Document, cit.document_id)
    # permissions are re-checked now: a revoked permission also hides old citations
    if doc is None or not can_read_document(db, p.id, p.tenant_id, doc):
        raise AppError(403, "forbidden", "Sie haben keinen Zugriff mehr auf dieses Dokument.")
    return _preview(db, doc, cit.chunk_id, cit.page, cit.quote)


def _preview(db: Session, doc: Document, chunk_id: uuid.UUID | None, page: int, quote: str) -> PreviewOut:
    ver = db.scalar(select(DocumentVersion).where(DocumentVersion.document_id == doc.id, DocumentVersion.version == doc.current_version))
    pages = ver.pages if ver and ver.pages else []
    text = next((str(pg["text"]) for pg in pages if int(pg["page"]) == page), "")
    chunk = db.get(Chunk, chunk_id) if chunk_id else None
    heading = chunk.heading if chunk else ""
    if chunk and chunk.page == page and chunk.char_end <= len(text):
        start, end = chunk.char_start, chunk.char_end
    else:  # document was re-indexed since: locate the quote
        probe = quote[:60]
        start = max(0, text.find(probe))
        end = start + len(quote) if probe and text.find(probe) >= 0 else start
    return PreviewOut(
        document_id=doc.id,
        title=doc.title,
        page=page,
        page_count=max(1, doc.page_count),
        heading=heading,
        text=text,
        highlight_start=start,
        highlight_end=end,
        can_download=True,
    )


@router.get("/search", response_model=list[SearchHit])
def search(q: str, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> list[SearchHit]:
    """Retrieval only (no generation, no cost): find passages the user may read."""
    if len(q.strip()) < 2:
        return []
    rr = retrieve(db, p.tenant_id, q[:500], user_id=p.id, top_k=10)
    return [
        SearchHit(
            document_id=h.document_id,
            title=h.title,
            collection=h.collection,
            page=h.page,
            heading=h.heading,
            snippet=h.content[:300],
            score=round(h.similarity, 3),
        )
        for h in rr.hits
    ]


@router.post("/ask", response_model=AskOut, tags=["api"])
def ask_api(body: AskIn, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> AskOut:
    """Programmatic access with an API key (`Authorization: Bearer wp_…`), same permissions as the key owner."""
    res = AnswerResult()
    sources: list[dict[str, Any]] = []
    for event, data in run_answer(
        db, tenant_id=p.tenant_id, question=body.question, user_id=p.id, is_demo=p.user.is_demo, channel="api", result=res
    ):
        if event == "sources":
            sources = data["sources"]
    db.commit()
    if res.blocked:
        raise AppError(402 if res.blocked == "budget_exhausted" else 429, res.blocked, res.text)
    used = set(res.used_markers)
    return AskOut(answer=res.text, answered=res.answered, sources=[s for s in sources if s["marker"] in used])


# --- DSGVO -----------------------------------------------------------------------------------


@router.get("/me/export")
def export_my_data(request: Request, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> dict[str, Any]:
    """Art. 15 DSGVO: everything stored about the signed-in person, as JSON."""
    u: User = p.user
    convs = db.scalars(select(Conversation).where(Conversation.user_id == u.id).order_by(Conversation.created_at)).all()
    audit(db, "privacy.export", principal=p, target_type="user", target_id=u.id, request=request)
    db.commit()
    return {
        "exportiert_am": datetime.now().isoformat(),
        "person": {
            "email": u.email,
            "vorname": u.first_name,
            "nachname": u.last_name,
            "abteilung": u.department,
            "rolle": u.role,
            "angelegt": u.created_at.isoformat(),
            "letzte_anmeldung": u.last_login_at.isoformat() if u.last_login_at else None,
        },
        "unterhaltungen": [
            {
                "titel": c.title,
                "angelegt": c.created_at.isoformat(),
                "nachrichten": [{"rolle": m.role, "inhalt": m.content, "zeit": m.created_at.isoformat()} for m in _messages(db, c)],
            }
            for c in convs
        ],
        "hinweis": "Fragenstatistiken werden ohne Personenbezug gespeichert und sind daher nicht enthalten.",
    }


@router.delete("/me/conversations", response_model=Ok)
def delete_my_conversations(request: Request, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> Ok:
    """Art. 17 DSGVO: delete all own conversations immediately."""
    n = db.execute(delete(Conversation).where(Conversation.user_id == p.id)).rowcount  # type: ignore[attr-defined]
    audit(db, "privacy.conversations_deleted", principal=p, target_type="user", target_id=p.id, details={"count": n}, request=request)
    db.commit()
    return Ok()
