"""Website widget: public endpoints (no account, public collections only) and its admin settings."""

import secrets
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import ADMIN, Principal, client_ip
from app.core.errors import AppError, not_found
from app.core.ratelimit import limiter
from app.core.security import sha256
from app.models import Handover, Widget, WidgetMessage, WidgetSession, now
from app.schemas.common import ORM
from app.services.answer import AnswerResult, run_answer
from app.services.audit import audit

router = APIRouter(prefix="/api/v1", tags=["widget"])

DISCLOSURE = (
    "Sie schreiben mit einem automatischen Assistenten (KI). Antworten stammen aus öffentlichen Unterlagen und können Fehler enthalten."
)


class WidgetPublic(BaseModel):
    name: str
    greeting: str
    accent_color: str
    handover_enabled: bool
    disclosure: str


class SessionIn(BaseModel):
    page_url: str = Field("", max_length=500)


class SessionOut(BaseModel):
    session_token: str
    visitor_label: str


class WidgetMsgOut(ORM):
    id: uuid.UUID
    sender: str
    content: str
    citations: list[dict[str, Any]]
    answered: bool
    created_at: datetime


class WidgetAskIn(BaseModel):
    question: str = Field(min_length=2, max_length=600)


class ThreadOut(BaseModel):
    messages: list[WidgetMsgOut]
    handover_status: str | None


class HandoverIn(BaseModel):
    contact_name: str = Field("", max_length=120)
    contact_email: EmailStr | None = None


class WidgetOut(ORM):
    id: uuid.UUID
    name: str
    public_key: str
    greeting: str
    accent_color: str
    allowed_origins: list[str]
    rate_per_minute: int
    daily_message_cap: int
    handover_enabled: bool
    enabled: bool
    sessions_30d: int = 0
    messages_today: int = 0
    open_handovers: int = 0


class WidgetIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    greeting: str = Field(min_length=2, max_length=500)
    accent_color: str = Field("#1d4ed8", pattern=r"^#[0-9a-fA-F]{6}$")
    allowed_origins: list[str] = Field(default_factory=list, max_length=10)
    rate_per_minute: int = Field(8, ge=1, le=60)
    daily_message_cap: int = Field(300, ge=10, le=10_000)
    handover_enabled: bool = True
    enabled: bool = True


# --- public --------------------------------------------------------------------------------


def _widget(db: Session, key: str, request: Request) -> Widget:
    w = db.scalar(select(Widget).where(Widget.public_key == key))
    if w is None or not w.enabled:
        raise not_found("Widget")
    origin = request.headers.get("origin")
    own = get_settings().public_origin.rstrip("/")
    if origin and w.allowed_origins and origin.rstrip("/") != own and origin.rstrip("/") not in [o.rstrip("/") for o in w.allowed_origins]:
        raise AppError(403, "origin_not_allowed", "Dieses Widget ist für diese Website nicht freigegeben.")
    return w


def _session(db: Session, w: Widget, token: str | None) -> WidgetSession:
    if not token:
        raise AppError(401, "no_session", "Sitzung fehlt.")
    s = db.scalar(select(WidgetSession).where(WidgetSession.token_hash == sha256(token), WidgetSession.widget_id == w.id))
    if s is None:
        raise AppError(401, "no_session", "Sitzung abgelaufen. Bitte die Seite neu laden.")
    return s


def _thread(db: Session, s: WidgetSession) -> ThreadOut:
    msgs = db.scalars(select(WidgetMessage).where(WidgetMessage.session_id == s.id).order_by(WidgetMessage.created_at)).all()
    h = db.scalar(select(Handover).where(Handover.session_id == s.id))
    return ThreadOut(messages=[WidgetMsgOut.model_validate(m) for m in msgs], handover_status=h.status if h else None)


@router.get("/public/widget/{key}", response_model=WidgetPublic)
def widget_config(key: str, request: Request, db: Session = Depends(get_db)) -> WidgetPublic:
    w = _widget(db, key, request)
    return WidgetPublic(
        name=w.name, greeting=w.greeting, accent_color=w.accent_color, handover_enabled=w.handover_enabled, disclosure=DISCLOSURE
    )


@router.post("/public/widget/{key}/sessions", response_model=SessionOut, status_code=201)
def widget_session(key: str, body: SessionIn, request: Request, db: Session = Depends(get_db)) -> SessionOut:
    w = _widget(db, key, request)
    if not limiter.hit(f"wsess:{client_ip(request)}", 20):
        raise AppError(429, "rate_limited", "Zu viele Anfragen. Bitte kurz warten.")
    token = secrets.token_urlsafe(32)
    label = f"Besucher {secrets.token_hex(2).upper()}"
    db.add(
        WidgetSession(
            widget_id=w.id,
            tenant_id=w.tenant_id,
            token_hash=sha256(token),
            visitor_label=label,
            page_url=body.page_url[:500],
            last_activity_at=now(),
        )
    )
    db.commit()
    return SessionOut(session_token=token, visitor_label=label)


@router.get("/public/widget/{key}/messages", response_model=ThreadOut)
def widget_thread(key: str, request: Request, x_widget_session: str | None = Header(None), db: Session = Depends(get_db)) -> ThreadOut:
    w = _widget(db, key, request)
    return _thread(db, _session(db, w, x_widget_session))


@router.post("/public/widget/{key}/messages", response_model=ThreadOut)
def widget_ask(
    key: str, body: WidgetAskIn, request: Request, x_widget_session: str | None = Header(None), db: Session = Depends(get_db)
) -> ThreadOut:
    w = _widget(db, key, request)
    s = _session(db, w, x_widget_session)
    if not limiter.hit(f"wmsg:{s.id}", w.rate_per_minute) or not limiter.hit(f"wmsg-ip:{client_ip(request)}", w.rate_per_minute * 2):
        raise AppError(429, "rate_limited", "Bitte etwas langsamer: Zu viele Nachrichten in kurzer Zeit.")
    today = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    count = (
        db.scalar(
            select(func.count())
            .select_from(WidgetMessage)
            .join(WidgetSession, WidgetSession.id == WidgetMessage.session_id)
            .where(WidgetSession.widget_id == w.id, WidgetMessage.sender == "visitor", WidgetMessage.created_at >= today)
        )
        or 0
    )
    if count >= w.daily_message_cap:
        raise AppError(429, "daily_cap", "Der Assistent ist für heute ausgelastet. Bitte versuchen Sie es morgen erneut.")
    question = body.question.strip()
    db.add(WidgetMessage(session_id=s.id, sender="visitor", content=question))
    s.last_activity_at = now()
    handover = db.scalar(select(Handover).where(Handover.session_id == s.id))
    if handover and handover.status in ("open", "claimed"):
        db.commit()  # a human is in charge now: no bot answer
        return _thread(db, s)
    res = AnswerResult()
    sources: list[dict[str, Any]] = []
    for event, data in run_answer(db, tenant_id=w.tenant_id, question=question, user_id=None, channel="widget", result=res):
        if event == "sources" and data["sources"]:
            sources = data["sources"]
    used = set(res.used_markers)
    cits = [{"marker": x["marker"], "title": x["title"], "page": x["page"]} for x in sources if x["marker"] in used]
    text = res.text
    if not res.answered and not res.blocked and w.handover_enabled:
        text += " Möchten Sie mit einer Mitarbeiterin oder einem Mitarbeiter sprechen?"
    db.add(WidgetMessage(session_id=s.id, sender="bot", content=text, citations=cits, answered=res.answered))
    db.commit()
    return _thread(db, s)


@router.post("/public/widget/{key}/handover", response_model=ThreadOut)
def widget_handover(
    key: str, body: HandoverIn, request: Request, x_widget_session: str | None = Header(None), db: Session = Depends(get_db)
) -> ThreadOut:
    w = _widget(db, key, request)
    if not w.handover_enabled:
        raise AppError(409, "handover_disabled", "Die Weiterleitung ist für dieses Widget deaktiviert.")
    s = _session(db, w, x_widget_session)
    existing = db.scalar(select(Handover).where(Handover.session_id == s.id))
    if existing is None:
        last_q = db.scalar(
            select(WidgetMessage.content)
            .where(WidgetMessage.session_id == s.id, WidgetMessage.sender == "visitor")
            .order_by(WidgetMessage.created_at.desc())
        )
        db.add(
            Handover(
                tenant_id=w.tenant_id,
                session_id=s.id,
                topic=(last_q or "Allgemeine Anfrage")[:300],
                contact_name=body.contact_name,
                contact_email=str(body.contact_email or ""),
            )
        )
        db.add(
            WidgetMessage(
                session_id=s.id, sender="system", content="Ihre Anfrage wurde an unser Team weitergeleitet. Wir melden uns hier im Chat."
            )
        )
    elif existing.status == "closed":
        existing.status, existing.closed_at, existing.claimed_by = "open", None, None
    db.commit()
    return _thread(db, s)


# --- admin -----------------------------------------------------------------------------------


def _stats(db: Session, w: Widget) -> WidgetOut:
    o = WidgetOut.model_validate(w)
    since = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    o.sessions_30d = (
        db.scalar(
            select(func.count())
            .select_from(WidgetSession)
            .where(WidgetSession.widget_id == w.id, WidgetSession.created_at >= func.now() - func.make_interval(0, 0, 0, 30))
        )
        or 0
    )
    o.messages_today = (
        db.scalar(
            select(func.count())
            .select_from(WidgetMessage)
            .join(WidgetSession, WidgetSession.id == WidgetMessage.session_id)
            .where(WidgetSession.widget_id == w.id, WidgetMessage.sender == "visitor", WidgetMessage.created_at >= since)
        )
        or 0
    )
    o.open_handovers = (
        db.scalar(
            select(func.count())
            .select_from(Handover)
            .join(WidgetSession, WidgetSession.id == Handover.session_id)
            .where(WidgetSession.widget_id == w.id, Handover.status != "closed")
        )
        or 0
    )
    return o


@router.get("/widgets", response_model=list[WidgetOut])
def list_widgets(db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> list[WidgetOut]:
    return [_stats(db, w) for w in db.scalars(select(Widget).where(Widget.tenant_id == p.tenant_id).order_by(Widget.name)).all()]


@router.post("/widgets", response_model=WidgetOut, status_code=201)
def create_widget(body: WidgetIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> WidgetOut:
    w = Widget(tenant_id=p.tenant_id, public_key="wk_" + secrets.token_urlsafe(12), **body.model_dump())
    db.add(w)
    db.flush()
    audit(db, "widget.created", principal=p, target_type="widget", target_id=w.id, target_label=w.name, request=request)
    db.commit()
    return _stats(db, w)


@router.patch("/widgets/{wid}", response_model=WidgetOut)
def update_widget(
    wid: uuid.UUID, body: WidgetIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)
) -> WidgetOut:
    w = db.get(Widget, wid)
    if w is None or w.tenant_id != p.tenant_id:
        raise not_found("Widget")
    for k, v in body.model_dump().items():
        setattr(w, k, v)
    audit(db, "widget.updated", principal=p, target_type="widget", target_id=w.id, target_label=w.name, request=request)
    db.commit()
    return _stats(db, w)
