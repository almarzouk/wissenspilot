"""Support inbox for handed-over widget chats, canned replies and knowledge articles."""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import Principal, require_roles
from app.core.errors import AppError, not_found
from app.models import (
    CannedReply,
    Collection,
    Document,
    Handover,
    KnowledgeArticle,
    User,
    WidgetMessage,
    WidgetSession,
    now,
)
from app.schemas.common import ORM, Ok
from app.services import ingest
from app.services.audit import audit

router = APIRouter(prefix="/api/v1", tags=["support"])
SUPPORT = require_roles("admin", "support")
WRITERS = require_roles("admin", "support", "redakteur")


class MsgOut(ORM):
    id: uuid.UUID
    sender: str
    content: str
    citations: list[dict]
    answered: bool
    created_at: datetime


class HandoverOut(ORM):
    id: uuid.UUID
    status: str
    topic: str
    contact_name: str
    contact_email: str
    created_at: datetime
    claimed_at: datetime | None
    closed_at: datetime | None
    claimed_by: uuid.UUID | None
    claimed_by_name: str = ""
    visitor_label: str = ""
    page_url: str = ""
    message_count: int = 0
    last_message: str = ""
    last_message_at: datetime | None = None


class HandoverDetail(HandoverOut):
    messages: list[MsgOut]


class ReplyIn(BaseModel):
    content: str = Field(min_length=1, max_length=4000)


class CannedOut(ORM):
    id: uuid.UUID
    title: str
    body: str
    shortcut: str


class CannedIn(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    body: str = Field(min_length=2, max_length=4000)
    shortcut: str = Field("", max_length=30, pattern=r"^[a-z0-9_-]*$")


class ArticleOut(ORM):
    id: uuid.UUID
    title: str
    body: str
    status: str
    collection_id: uuid.UUID | None
    document_id: uuid.UUID | None
    handover_id: uuid.UUID | None
    created_at: datetime
    published_at: datetime | None
    author_name: str = ""


class ArticleIn(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=10, max_length=20_000)
    collection_id: uuid.UUID | None = None


class PublishIn(BaseModel):
    collection_id: uuid.UUID


def _handover(db: Session, p: Principal, hid: uuid.UUID) -> Handover:
    h = db.get(Handover, hid)
    if h is None or h.tenant_id != p.tenant_id:
        raise not_found("Anfrage")
    return h


def _hout(db: Session, h: Handover) -> HandoverOut:
    o = HandoverOut.model_validate(h)
    s = db.get(WidgetSession, h.session_id)
    if s:
        o.visitor_label, o.page_url = s.visitor_label, s.page_url
    if h.claimed_by:
        u = db.get(User, h.claimed_by)
        o.claimed_by_name = u.full_name if u else ""
    last = db.scalar(select(WidgetMessage).where(WidgetMessage.session_id == h.session_id).order_by(WidgetMessage.created_at.desc()))
    o.message_count = db.scalar(select(func.count()).select_from(WidgetMessage).where(WidgetMessage.session_id == h.session_id)) or 0
    if last:
        o.last_message, o.last_message_at = last.content[:160], last.created_at
    return o


@router.get("/inbox", response_model=list[HandoverOut])
def inbox(
    status: Literal["open", "claimed", "closed", "active"] = "active", db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)
) -> list[HandoverOut]:
    stmt = select(Handover).where(Handover.tenant_id == p.tenant_id)
    stmt = stmt.where(Handover.status != "closed") if status == "active" else stmt.where(Handover.status == status)
    return [_hout(db, h) for h in db.scalars(stmt.order_by(Handover.created_at.desc()).limit(200)).all()]


@router.get("/handovers/{hid}", response_model=HandoverDetail)
def handover_detail(hid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)) -> HandoverDetail:
    h = _handover(db, p, hid)
    msgs = db.scalars(select(WidgetMessage).where(WidgetMessage.session_id == h.session_id).order_by(WidgetMessage.created_at)).all()
    return HandoverDetail(**_hout(db, h).model_dump(), messages=[MsgOut.model_validate(m) for m in msgs])


@router.post("/handovers/{hid}/claim", response_model=HandoverDetail)
def claim(hid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)) -> HandoverDetail:
    h = _handover(db, p, hid)
    if h.status == "closed":
        raise AppError(409, "closed", "Diese Anfrage ist bereits abgeschlossen.")
    if h.status == "claimed" and h.claimed_by != p.id:
        raise AppError(409, "already_claimed", "Diese Anfrage wurde bereits von einer Kollegin oder einem Kollegen übernommen.")
    h.status, h.claimed_by, h.claimed_at = "claimed", p.id, now()
    db.add(WidgetMessage(session_id=h.session_id, sender="system", content=f"{p.user.first_name} aus dem Support-Team ist jetzt im Chat."))
    audit(db, "handover.claimed", principal=p, target_type="handover", target_id=h.id, target_label=h.topic, request=request)
    db.commit()
    return handover_detail(hid, db, p)


@router.post("/handovers/{hid}/reply", response_model=HandoverDetail)
def reply(hid: uuid.UUID, body: ReplyIn, db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)) -> HandoverDetail:
    h = _handover(db, p, hid)
    if h.status != "claimed" or h.claimed_by != p.id:
        raise AppError(409, "not_claimed", "Bitte die Anfrage zuerst übernehmen.")
    db.add(WidgetMessage(session_id=h.session_id, sender="agent", content=body.content, agent_id=p.id))
    db.commit()
    return handover_detail(hid, db, p)


@router.post("/handovers/{hid}/close", response_model=HandoverDetail)
def close(hid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)) -> HandoverDetail:
    h = _handover(db, p, hid)
    h.status, h.closed_at = "closed", now()
    db.add(WidgetMessage(session_id=h.session_id, sender="system", content="Das Gespräch wurde beendet. Vielen Dank!"))
    audit(db, "handover.closed", principal=p, target_type="handover", target_id=h.id, target_label=h.topic, request=request)
    db.commit()
    return handover_detail(hid, db, p)


@router.post("/handovers/{hid}/article", response_model=ArticleOut, status_code=201)
def article_from_handover(hid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)) -> ArticleOut:
    """Turn a recurring question into a draft article: question as title, agent answers as body."""
    h = _handover(db, p, hid)
    answers = db.scalars(
        select(WidgetMessage.content)
        .where(WidgetMessage.session_id == h.session_id, WidgetMessage.sender == "agent")
        .order_by(WidgetMessage.created_at)
    ).all()
    body = "\n\n".join(answers) or "Antwort hier ergänzen."
    a = KnowledgeArticle(
        tenant_id=p.tenant_id, title=h.topic[:200], body=f"## Frage\n\n{h.topic}\n\n## Antwort\n\n{body}", handover_id=h.id, author_id=p.id
    )
    db.add(a)
    db.flush()
    audit(db, "article.drafted", principal=p, target_type="article", target_id=a.id, target_label=a.title, request=request)
    db.commit()
    return _aout(db, a)


# --- canned replies ------------------------------------------------------------------------------


@router.get("/canned-replies", response_model=list[CannedOut])
def canned(db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)) -> list[CannedReply]:
    return list(db.scalars(select(CannedReply).where(CannedReply.tenant_id == p.tenant_id).order_by(CannedReply.title)).all())


@router.post("/canned-replies", response_model=CannedOut, status_code=201)
def create_canned(body: CannedIn, db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)) -> CannedReply:
    c = CannedReply(tenant_id=p.tenant_id, **body.model_dump())
    db.add(c)
    db.commit()
    return c


def _canned(db: Session, p: Principal, cid: uuid.UUID) -> CannedReply:
    c = db.get(CannedReply, cid)
    if c is None or c.tenant_id != p.tenant_id:
        raise not_found("Textbaustein")
    return c


@router.patch("/canned-replies/{cid}", response_model=CannedOut)
def update_canned(cid: uuid.UUID, body: CannedIn, db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)) -> CannedReply:
    c = _canned(db, p, cid)
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    db.commit()
    return c


@router.delete("/canned-replies/{cid}", response_model=Ok)
def delete_canned(cid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(SUPPORT)) -> Ok:
    db.delete(_canned(db, p, cid))
    db.commit()
    return Ok()


# --- knowledge articles --------------------------------------------------------------------------


def _article(db: Session, p: Principal, aid: uuid.UUID) -> KnowledgeArticle:
    a = db.get(KnowledgeArticle, aid)
    if a is None or a.tenant_id != p.tenant_id:
        raise not_found("Artikel")
    return a


def _aout(db: Session, a: KnowledgeArticle) -> ArticleOut:
    o = ArticleOut.model_validate(a)
    if a.author_id:
        u = db.get(User, a.author_id)
        o.author_name = u.full_name if u else ""
    return o


@router.get("/articles", response_model=list[ArticleOut])
def articles(
    status: Literal["draft", "published"] | None = None, db: Session = Depends(get_db), p: Principal = Depends(WRITERS)
) -> list[ArticleOut]:
    stmt = select(KnowledgeArticle).where(KnowledgeArticle.tenant_id == p.tenant_id)
    if status:
        stmt = stmt.where(KnowledgeArticle.status == status)
    return [_aout(db, a) for a in db.scalars(stmt.order_by(KnowledgeArticle.created_at.desc())).all()]


@router.post("/articles", response_model=ArticleOut, status_code=201)
def create_article(body: ArticleIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(WRITERS)) -> ArticleOut:
    a = KnowledgeArticle(tenant_id=p.tenant_id, title=body.title, body=body.body, collection_id=body.collection_id, author_id=p.id)
    db.add(a)
    db.flush()
    audit(db, "article.drafted", principal=p, target_type="article", target_id=a.id, target_label=a.title, request=request)
    db.commit()
    return _aout(db, a)


@router.get("/articles/{aid}", response_model=ArticleOut)
def get_article(aid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(WRITERS)) -> ArticleOut:
    return _aout(db, _article(db, p, aid))


@router.patch("/articles/{aid}", response_model=ArticleOut)
def update_article(aid: uuid.UUID, body: ArticleIn, db: Session = Depends(get_db), p: Principal = Depends(WRITERS)) -> ArticleOut:
    a = _article(db, p, aid)
    a.title, a.body = body.title, body.body
    if body.collection_id:
        a.collection_id = body.collection_id
    db.commit()
    return _aout(db, a)


@router.delete("/articles/{aid}", response_model=Ok)
def delete_article(aid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(WRITERS)) -> Ok:
    a = _article(db, p, aid)
    if a.status == "published":
        raise AppError(409, "published", "Veröffentlichte Artikel werden über das Dokument gelöscht.")
    db.delete(a)
    db.commit()
    return Ok()


@router.post("/articles/{aid}/publish", response_model=ArticleOut)
def publish_article(
    aid: uuid.UUID, body: PublishIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(WRITERS)
) -> ArticleOut:
    """Publishing indexes the article like any document, so the assistant can answer the question next time."""
    a = _article(db, p, aid)
    col = db.get(Collection, body.collection_id)
    if col is None or col.tenant_id != p.tenant_id:
        raise not_found("Sammlung")
    data = f"# {a.title}\n\n{a.body}\n".encode()
    doc = db.get(Document, a.document_id) if a.document_id else None
    if doc is None:
        doc = ingest.add_document(
            db, tenant_id=p.tenant_id, collection=col, filename=f"artikel-{str(a.id)[:8]}.md", data=data, title=a.title, user_id=p.id
        )
        a.document_id = doc.id
    else:
        ingest.add_version(db, doc, doc.filename, data, p.id, note="Artikel aktualisiert")
    a.status, a.collection_id, a.published_at = "published", col.id, now()
    audit(
        db,
        "article.published",
        principal=p,
        target_type="article",
        target_id=a.id,
        target_label=a.title,
        details={"collection": col.name},
        request=request,
    )
    db.commit()
    return _aout(db, a)
