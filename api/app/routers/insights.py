"""Analytics (aggregated, no person linking), usage and budgets, model routing, audit, settings, dashboard."""

import re
import uuid
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import Integer, case, cast, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import ADMIN, ANY_USER, Principal
from app.core.errors import AppError
from app.models import (
    AuditEvent,
    Collection,
    Conversation,
    Document,
    EvalRun,
    Feedback,
    Handover,
    Message,
    ModelRoute,
    RetentionPolicy,
    RetrievalLog,
    Tenant,
    UsageRecord,
    User,
)
from app.schemas.common import ORM, Page, PageParams, paginate
from app.services import budget as budget_svc
from app.services.audit import audit
from app.services.config import active_config
from app.services.days import local, window
from app.services.llm import MODEL_CATALOG

router = APIRouter(prefix="/api/v1", tags=["insights"])

_STOP = set(
    [
        "aber",
        "alle",
        "allem",
        "allen",
        "aller",
        "alles",
        "also",
        "auch",
        "auf",
        "aus",
        "bei",
        "beim",
        "bin",
        "bis",
        "bitte",
        "dann",
        "darf",
        "das",
        "dass",
        "dem",
        "den",
        "denn",
        "der",
        "des",
        "die",
        "dies",
        "diese",
        "diesem",
        "diesen",
        "dieser",
        "dir",
        "doch",
        "dort",
        "durch",
        "ein",
        "eine",
        "einem",
        "einen",
        "einer",
        "eines",
        "euch",
        "für",
        "gibt",
        "habe",
        "haben",
        "hat",
        "ich",
        "ihr",
        "ihre",
        "im",
        "in",
        "ist",
        "kann",
        "kein",
        "keine",
        "man",
        "mehr",
        "mein",
        "mich",
        "mir",
        "mit",
        "muss",
        "nach",
        "nicht",
        "noch",
        "nur",
        "oder",
        "ohne",
        "sich",
        "sie",
        "sind",
        "so",
        "über",
        "um",
        "und",
        "uns",
        "unser",
        "unter",
        "vom",
        "von",
        "vor",
        "war",
        "was",
        "weil",
        "welche",
        "welcher",
        "wenn",
        "wer",
        "werden",
        "wie",
        "wieviel",
        "wieviele",
        "viele",
        "wir",
        "wird",
        "wo",
        "zu",
        "zum",
        "zur",
        "gilt",
        "geht",
        "wann",
        "warum",
        "welches",
        "können",
        "müssen",
        "soll",
        "sollte",
        "darf",
        "dürfen",
    ]
)


def _since(days: int) -> datetime:
    return window(days)[1]


class Overview(BaseModel):
    questions: int
    answered_rate: float
    unanswered: int
    positive_feedback_rate: float | None
    feedback_count: int
    avg_latency_ms: int
    widget_questions: int
    daily: list[dict]


class TopQuestion(BaseModel):
    question: str
    count: int
    answered_rate: float
    last_asked: datetime


class Gap(BaseModel):
    topic: str
    count: int
    examples: list[str]
    suggestion: str


class FeedbackRow(BaseModel):
    reason: str
    count: int


@router.get("/analytics/overview", response_model=Overview)
def overview(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> Overview:
    base = select(RetrievalLog).where(
        RetrievalLog.tenant_id == p.tenant_id, RetrievalLog.created_at >= _since(days), RetrievalLog.channel != "eval"
    )
    sub = base.subquery()
    total, answered, lat, widget = db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(cast(sub.c.answered, Integer)), 0),
            func.coalesce(func.avg(sub.c.latency_ms), 0),
            func.coalesce(func.sum(case((sub.c.channel == "widget", 1), else_=0)), 0),
        )
    ).one()
    fb = db.execute(
        select(func.count(), func.coalesce(func.sum(case((Feedback.rating > 0, 1), else_=0)), 0)).where(
            Feedback.tenant_id == p.tenant_id, Feedback.created_at >= _since(days)
        )
    ).one()
    day = func.date(local(sub.c.created_at))
    per_day = {
        d: (n, int(a or 0)) for d, n, a in db.execute(select(day, func.count(), func.sum(cast(sub.c.answered, Integer))).group_by(day))
    }
    return Overview(
        questions=total,
        answered_rate=(answered / total) if total else 0,
        unanswered=total - answered,
        positive_feedback_rate=(fb[1] / fb[0]) if fb[0] else None,
        feedback_count=fb[0],
        avg_latency_ms=int(lat),
        widget_questions=int(widget),
        daily=[
            {"day": d.isoformat(), "questions": per_day.get(d, (0, 0))[0], "answered": per_day.get(d, (0, 0))[1]} for d in window(days)[0]
        ],
    )


@router.get("/analytics/top-questions", response_model=list[TopQuestion])
def top_questions(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> list[TopQuestion]:
    rows = db.execute(
        select(
            func.min(RetrievalLog.question), func.count(), func.avg(cast(RetrievalLog.answered, Integer)), func.max(RetrievalLog.created_at)
        )
        .where(RetrievalLog.tenant_id == p.tenant_id, RetrievalLog.created_at >= _since(days), RetrievalLog.channel != "eval")
        .group_by(RetrievalLog.normalized)
        .order_by(func.count().desc())
        .limit(20)
    ).all()
    return [TopQuestion(question=q, count=n, answered_rate=float(a or 0), last_asked=t) for q, n, a, t in rows]


@router.get("/analytics/unanswered", response_model=list[TopQuestion])
def unanswered(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> list[TopQuestion]:
    rows = db.execute(
        select(func.min(RetrievalLog.question), func.count(), func.max(RetrievalLog.created_at))
        .where(
            RetrievalLog.tenant_id == p.tenant_id,
            RetrievalLog.created_at >= _since(days),
            RetrievalLog.answered.is_(False),
            RetrievalLog.channel != "eval",
        )
        .group_by(RetrievalLog.normalized)
        .order_by(func.count().desc(), func.max(RetrievalLog.created_at).desc())
        .limit(50)
    ).all()
    return [TopQuestion(question=q, count=n, answered_rate=0, last_asked=t) for q, n, t in rows]


@router.get("/analytics/gaps", response_model=list[Gap])
def gaps(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> list[Gap]:
    """Content gaps: frequent terms in questions without an answer, with a writing suggestion."""
    qs = db.scalars(
        select(RetrievalLog.question).where(
            RetrievalLog.tenant_id == p.tenant_id,
            RetrievalLog.created_at >= _since(days),
            RetrievalLog.answered.is_(False),
            RetrievalLog.channel != "eval",
        )
    ).all()
    terms: Counter[str] = Counter()
    examples: dict[str, list[str]] = {}
    for q in qs:
        seen = set()
        for w in re.findall(r"[A-Za-zÄÖÜäöüß][\wäöüß-]{4,}", q):
            key = w.lower()
            if key in _STOP or key in seen:
                continue
            seen.add(key)
            terms[key] += 1
            ex = examples.setdefault(key, [])
            if len(ex) < 3 and q not in ex:
                ex.append(q)
    out = []
    for term, n in terms.most_common(12):
        label = term.capitalize()
        out.append(
            Gap(
                topic=label,
                count=n,
                examples=examples[term],
                suggestion=f"Artikel zu „{label}“ schreiben oder vorhandene Unterlagen dazu in eine Sammlung aufnehmen.",
            )
        )
    return out


@router.get("/analytics/feedback", response_model=list[FeedbackRow])
def feedback_reasons(
    days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db), p: Principal = Depends(ADMIN)
) -> list[FeedbackRow]:
    rows = db.execute(
        select(Feedback.reason, func.count())
        .where(Feedback.tenant_id == p.tenant_id, Feedback.rating < 0, Feedback.created_at >= _since(days))
        .group_by(Feedback.reason)
    ).all()
    return [FeedbackRow(reason=r or "ohne Angabe", count=n) for r, n in rows]


# --- usage, budgets and models --------------------------------------------------------------


class UsageSummary(BaseModel):
    month_cost_cents: float
    monthly_limit_cents: int
    month_percent: float
    tokens_in: int
    tokens_out: int
    questions: int
    provider: str
    alert_threshold: int
    per_user_daily_questions: int
    estimated: bool


class DailyUsage(BaseModel):
    day: date
    cost_cents: float
    questions: int
    tokens: int


class UserUsage(BaseModel):
    user_id: uuid.UUID | None
    name: str
    department: str
    questions: int
    tokens: int
    cost_cents: float


class BudgetIn(BaseModel):
    monthly_limit_cents: int = Field(ge=0, le=10_000_000)
    per_user_daily_questions: int = Field(ge=1, le=10_000)
    alert_threshold: int = Field(ge=10, le=100)


class ModelInfo(BaseModel):
    model: str
    input_cents_per_million: int
    output_cents_per_million: int
    description: str


class RouteOut(ORM):
    task: str
    model: str


class RoutesIn(BaseModel):
    routes: list[RouteOut]


class ModelsOut(BaseModel):
    provider: str
    catalog: list[ModelInfo]
    routes: list[RouteOut]


@router.get("/usage/summary", response_model=UsageSummary)
def usage_summary(db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> UsageSummary:
    b = budget_svc.budget_for(db, p.tenant_id)
    st = budget_svc.state(db, p.tenant_id)
    tin, tout, n = db.execute(
        select(func.coalesce(func.sum(UsageRecord.tokens_in), 0), func.coalesce(func.sum(UsageRecord.tokens_out), 0), func.count()).where(
            UsageRecord.tenant_id == p.tenant_id, UsageRecord.day >= budget_svc.month_start()
        )
    ).one()
    db.commit()
    prov = get_settings().effective_llm_provider
    return UsageSummary(
        month_cost_cents=st.month_cost_microcents / 10000,
        monthly_limit_cents=b.monthly_limit_cents,
        month_percent=st.month_percent,
        tokens_in=tin,
        tokens_out=tout,
        questions=n,
        provider=prov,
        alert_threshold=b.alert_threshold,
        per_user_daily_questions=b.per_user_daily_questions,
        estimated=prov == "stub",
    )


@router.get("/usage/daily", response_model=list[DailyUsage])
def usage_daily(days: int = Query(30, ge=7, le=180), db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> list[DailyUsage]:
    rows = db.execute(
        select(
            UsageRecord.day, func.sum(UsageRecord.cost_microcents), func.count(), func.sum(UsageRecord.tokens_in + UsageRecord.tokens_out)
        )
        .where(UsageRecord.tenant_id == p.tenant_id, UsageRecord.day >= (datetime.now(UTC) - timedelta(days=days)).date())
        .group_by(UsageRecord.day)
        .order_by(UsageRecord.day)
    ).all()
    return [DailyUsage(day=d, cost_cents=(c or 0) / 10000, questions=n, tokens=int(t or 0)) for d, c, n, t in rows]


@router.get("/usage/by-user", response_model=list[UserUsage])
def usage_by_user(db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> list[UserUsage]:
    rows = db.execute(
        select(
            UsageRecord.user_id,
            func.count(),
            func.sum(UsageRecord.tokens_in + UsageRecord.tokens_out),
            func.sum(UsageRecord.cost_microcents),
        )
        .where(UsageRecord.tenant_id == p.tenant_id, UsageRecord.day >= budget_svc.month_start())
        .group_by(UsageRecord.user_id)
        .order_by(func.sum(UsageRecord.cost_microcents).desc())
        .limit(25)
    ).all()
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_([r[0] for r in rows if r[0]]))).all()}
    out = []
    for uid, n, t, c in rows:
        u = users.get(uid) if uid else None
        out.append(
            UserUsage(
                user_id=uid,
                name=u.full_name if u else "Website-Widget",
                department=u.department if u else "Öffentlich",
                questions=n,
                tokens=int(t or 0),
                cost_cents=(c or 0) / 10000,
            )
        )
    return out


@router.put("/budget", response_model=UsageSummary)
def set_budget(body: BudgetIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> UsageSummary:
    b = budget_svc.budget_for(db, p.tenant_id)
    before = b.monthly_limit_cents
    for k, v in body.model_dump().items():
        setattr(b, k, v)
    audit(
        db,
        "budget.updated",
        principal=p,
        target_type="budget",
        target_id=b.id,
        target_label="Monatsbudget",
        details={"monthly_limit_cents": f"{before} → {b.monthly_limit_cents}"},
        request=request,
    )
    db.commit()
    return usage_summary(db, p)


@router.get("/models", response_model=ModelsOut)
def models(db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> ModelsOut:
    routes = {r.task: r.model for r in db.scalars(select(ModelRoute).where(ModelRoute.tenant_id == p.tenant_id)).all()}
    tasks = ["answer", "widget"]
    return ModelsOut(
        provider=get_settings().effective_llm_provider,
        catalog=[
            ModelInfo(model=m, input_cents_per_million=i, output_cents_per_million=o, description=d)
            for m, (i, o, d) in MODEL_CATALOG.items()
        ],
        routes=[RouteOut(task=t, model=routes.get(t, budget_svc.routed_model(db, p.tenant_id, t))) for t in tasks],
    )


@router.put("/models/routes", response_model=ModelsOut)
def set_routes(body: RoutesIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> ModelsOut:
    for r in body.routes:
        if r.model not in MODEL_CATALOG or r.task not in ("answer", "widget"):
            raise AppError(422, "invalid_model", f"Unbekanntes Modell oder Aufgabe: {r.task} / {r.model}")
        row = db.scalar(select(ModelRoute).where(ModelRoute.tenant_id == p.tenant_id, ModelRoute.task == r.task))
        if row is None:
            db.add(ModelRoute(tenant_id=p.tenant_id, task=r.task, model=r.model))
        else:
            row.model = r.model
    audit(
        db,
        "models.routed",
        principal=p,
        target_type="models",
        target_label="Modellauswahl",
        details={r.task: r.model for r in body.routes},
        request=request,
    )
    db.commit()
    return models(db, p)


# --- audit, settings -----------------------------------------------------------------------------


class AuditOut(ORM):
    id: uuid.UUID
    actor_label: str
    action: str
    target_type: str
    target_label: str
    details: dict
    ip_masked: str
    created_at: datetime


@router.get("/audit", response_model=Page[AuditOut])
def audit_log(action: str | None = None, pp: PageParams = Depends(), db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> dict:
    stmt = select(AuditEvent).where(AuditEvent.tenant_id == p.tenant_id)
    if action:
        stmt = stmt.where(AuditEvent.action.like(f"{action}%"))
    if pp.q:
        like = f"%{pp.q.lower()}%"
        stmt = stmt.where(func.lower(AuditEvent.actor_label + " " + AuditEvent.target_label).like(like))
    return paginate(db, stmt.order_by(AuditEvent.created_at.desc()), pp)


class RetentionOut(ORM):
    conversation_days: int
    widget_days: int
    retrieval_log_days: int
    audit_days: int


class RetentionIn(BaseModel):
    conversation_days: int = Field(ge=1, le=3650)
    widget_days: int = Field(ge=1, le=3650)
    retrieval_log_days: int = Field(ge=7, le=3650)
    audit_days: int = Field(ge=180, le=3650)


def retention_for(db: Session, tenant_id: uuid.UUID) -> RetentionPolicy:
    r = db.scalar(select(RetentionPolicy).where(RetentionPolicy.tenant_id == tenant_id))
    if r is None:
        r = RetentionPolicy(tenant_id=tenant_id)
        db.add(r)
        db.flush()
    return r


@router.get("/settings/retention", response_model=RetentionOut)
def get_retention(db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> RetentionPolicy:
    r = retention_for(db, p.tenant_id)
    db.commit()
    return r


@router.put("/settings/retention", response_model=RetentionOut)
def put_retention(body: RetentionIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> RetentionPolicy:
    r = retention_for(db, p.tenant_id)
    for k, v in body.model_dump().items():
        setattr(r, k, v)
    audit(
        db,
        "retention.updated",
        principal=p,
        target_type="settings",
        target_label="Aufbewahrungsfristen",
        details=body.model_dump(),
        request=request,
    )
    db.commit()
    return r


class TenantOut(ORM):
    id: uuid.UUID
    name: str
    industry: str
    city: str


class TenantIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    industry: str = Field("", max_length=120)
    city: str = Field("", max_length=120)


@router.get("/tenant", response_model=TenantOut)
def get_tenant(db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> Tenant:
    t = db.get(Tenant, p.tenant_id)
    assert t is not None
    return t


@router.patch("/tenant", response_model=TenantOut)
def patch_tenant(body: TenantIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> Tenant:
    t = db.get(Tenant, p.tenant_id)
    assert t is not None
    for k, v in body.model_dump().items():
        setattr(t, k, v)
    audit(db, "tenant.updated", principal=p, target_type="tenant", target_id=t.id, target_label=t.name, request=request)
    db.commit()
    return t


# --- dashboard ------------------------------------------------------------------------------------


class Dashboard(BaseModel):
    role: str
    my_conversations: int
    my_questions_today: int
    daily_limit: int
    readable_collections: int
    documents: int | None = None
    failed_documents: int | None = None
    open_handovers: int | None = None
    answered_rate_7d: float | None = None
    budget_percent: float | None = None
    last_eval_hit_rate: float | None = None
    config_version: int | None = None
    suggestions: list[str]


SUGGESTIONS = {
    "personal": [
        "Wie viele Urlaubstage habe ich pro Jahr?",
        "Wie beantrage ich ein Sabbatical?",
        "Wie hoch ist der Zuschuss zum Deutschlandticket?",
    ],
    "vertrieb": [
        "Welche Rabattstaffel gilt für Rahmenverträge?",
        "Wie lange ist ein Angebot gültig?",
        "Wie hoch ist die Garantie auf die BM-600?",
    ],
    "default": [
        "Wie viele Tage Homeoffice sind pro Woche möglich?",
        "Was bedeutet Fehlercode E-214 an der BM-400?",
        "Wie werden Reisekosten abgerechnet?",
    ],
}


@router.get("/dashboard", response_model=Dashboard)
def dashboard(db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> Dashboard:
    from app.services.permissions import readable_collection_ids

    convs = db.scalar(select(func.count()).select_from(Conversation).where(Conversation.user_id == p.id)) or 0
    st = budget_svc.state(db, p.tenant_id, p.id)
    limit = min(st.per_user_daily_questions, get_settings().demo_daily_questions) if p.user.is_demo else st.per_user_daily_questions
    dept = (p.user.department or "").lower()
    key = "personal" if "personal" in dept else "vertrieb" if "vertrieb" in dept else "default"
    d = Dashboard(
        role=p.role,
        my_conversations=convs,
        my_questions_today=st.user_questions_today,
        daily_limit=limit,
        readable_collections=len(readable_collection_ids(db, p.id, p.tenant_id)),
        suggestions=SUGGESTIONS[key],
    )
    if p.role in ("admin", "redakteur"):
        d.documents = db.scalar(select(func.count()).select_from(Document).where(Document.tenant_id == p.tenant_id))
        d.failed_documents = db.scalar(
            select(func.count()).select_from(Document).where(Document.tenant_id == p.tenant_id, Document.status == "failed")
        )
        cfg = active_config(db, p.tenant_id)
        d.config_version = cfg.version
        last = db.scalar(
            select(EvalRun).where(EvalRun.config_version_id == cfg.id, EvalRun.status == "done").order_by(EvalRun.created_at.desc())
        )
        d.last_eval_hit_rate = last.hit_rate if last else None
    if p.role in ("admin", "support"):
        d.open_handovers = db.scalar(
            select(func.count()).select_from(Handover).where(Handover.tenant_id == p.tenant_id, Handover.status != "closed")
        )
    if p.role == "admin":
        n, a = db.execute(
            select(func.count(), func.coalesce(func.sum(cast(RetrievalLog.answered, Integer)), 0)).where(
                RetrievalLog.tenant_id == p.tenant_id, RetrievalLog.created_at >= _since(7), RetrievalLog.channel != "eval"
            )
        ).one()
        d.answered_rate_7d = (a / n) if n else None
        d.budget_percent = st.month_percent
    db.commit()
    return d


__all__ = ["Collection", "Literal", "Message"]
