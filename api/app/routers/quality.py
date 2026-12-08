"""Golden question sets, evaluation runs and the configuration gate."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import EDITOR, Principal
from app.core.errors import AppError, not_found
from app.models import (
    ConfigVersion,
    Document,
    EvalQuestion,
    EvalResult,
    EvalRun,
    EvalSet,
    IngestionJob,
    now,
)
from app.schemas.common import ORM, Ok
from app.services import evaluation, ingest
from app.services.audit import audit
from app.services.config import active_config

router = APIRouter(prefix="/api/v1", tags=["quality"])


class EvalSetOut(ORM):
    id: uuid.UUID
    name: str
    description: str
    max_regression: float
    question_count: int = 0
    last_run: "RunOut | None" = None


class EvalSetIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field("", max_length=500)
    max_regression: float = Field(0.05, ge=0, le=0.5)


class QuestionOut(ORM):
    id: uuid.UUID
    question: str
    expected_answer: str
    expected_document_id: uuid.UUID | None
    expected_document_title: str = ""
    expect_no_answer: bool


class QuestionIn(BaseModel):
    question: str = Field(min_length=5, max_length=1000)
    expected_answer: str = Field("", max_length=2000)
    expected_document_id: uuid.UUID | None = None
    expect_no_answer: bool = False


class EvalSetDetail(EvalSetOut):
    questions: list[QuestionOut]


class RunOut(ORM):
    id: uuid.UUID
    eval_set_id: uuid.UUID
    config_version_id: uuid.UUID
    config_version: int = 0
    status: str
    hit_rate: float | None
    mrr: float | None
    groundedness: float | None
    no_answer_accuracy: float | None
    question_count: int
    triggered_by: str
    created_at: datetime
    finished_at: datetime | None
    error: str


class ResultOut(ORM):
    question_id: uuid.UUID
    question: str = ""
    expected_document_title: str = ""
    expect_no_answer: bool = False
    hit: bool
    rank: int | None
    answered: bool
    grounded: bool
    top_score: float
    retrieved: list[dict]


class RunDetail(RunOut):
    results: list[ResultOut]
    baseline: RunOut | None = None


class RunIn(BaseModel):
    eval_set_id: uuid.UUID
    config_version_id: uuid.UUID | None = None


class ConfigOut(ORM):
    id: uuid.UUID
    version: int
    chunk_size: int
    chunk_overlap: int
    top_k: int
    min_score: float
    status: str
    note: str
    decision: str
    created_at: datetime
    activated_at: datetime | None
    hit_rate: float | None = None


class ConfigIn(BaseModel):
    chunk_size: int = Field(ge=40, le=600)
    chunk_overlap: int = Field(ge=0, le=200)
    top_k: int = Field(ge=1, le=12)
    min_score: float = Field(ge=0.05, le=0.95)
    note: str = Field("", max_length=300)
    eval_set_id: uuid.UUID


class TrendPoint(BaseModel):
    run_id: uuid.UUID
    at: datetime
    config_version: int
    hit_rate: float
    mrr: float
    groundedness: float
    status: str


def _set(db: Session, p: Principal, sid: uuid.UUID) -> EvalSet:
    s = db.get(EvalSet, sid)
    if s is None or s.tenant_id != p.tenant_id:
        raise not_found("Fragenset")
    return s


def _run_out(db: Session, r: EvalRun) -> RunOut:
    o = RunOut.model_validate(r)
    cfg = db.get(ConfigVersion, r.config_version_id)
    o.config_version = cfg.version if cfg else 0
    return o


def start_run(
    db: Session, tenant_id: uuid.UUID, eval_set: EvalSet, cfg: ConfigVersion, triggered_by: str, user_id: uuid.UUID | None
) -> EvalRun:
    run = EvalRun(tenant_id=tenant_id, eval_set_id=eval_set.id, config_version_id=cfg.id, triggered_by=triggered_by, started_by=user_id)
    db.add(run)
    db.flush()
    if get_settings().ingest_inline:
        evaluation.execute_run(db, run)
    else:
        db.add(IngestionJob(tenant_id=tenant_id, kind="eval", payload={"run_id": str(run.id)}))
    return run


@router.get("/eval-sets", response_model=list[EvalSetOut])
def list_sets(db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[EvalSetOut]:
    out = []
    for s in db.scalars(select(EvalSet).where(EvalSet.tenant_id == p.tenant_id).order_by(EvalSet.name)).all():
        o = EvalSetOut.model_validate(s)
        o.question_count = db.scalar(select(func.count()).select_from(EvalQuestion).where(EvalQuestion.eval_set_id == s.id)) or 0
        last = db.scalar(select(EvalRun).where(EvalRun.eval_set_id == s.id).order_by(EvalRun.created_at.desc()))
        o.last_run = _run_out(db, last) if last else None
        out.append(o)
    return out


@router.post("/eval-sets", response_model=EvalSetOut, status_code=201)
def create_set(body: EvalSetIn, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> EvalSet:
    s = EvalSet(tenant_id=p.tenant_id, **body.model_dump())
    db.add(s)
    db.commit()
    return s


@router.get("/eval-sets/{sid}", response_model=EvalSetDetail)
def get_set(sid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> EvalSetDetail:
    s = _set(db, p, sid)
    qs = db.scalars(select(EvalQuestion).where(EvalQuestion.eval_set_id == s.id).order_by(EvalQuestion.created_at)).all()
    titles = dict(
        db.execute(
            select(Document.id, Document.title).where(Document.id.in_([q.expected_document_id for q in qs if q.expected_document_id]))
        ).all()
    )
    questions = []
    for q in qs:
        o = QuestionOut.model_validate(q)
        o.expected_document_title = titles.get(q.expected_document_id, "") if q.expected_document_id else ""
        questions.append(o)
    base = EvalSetOut.model_validate(s)
    last = db.scalar(select(EvalRun).where(EvalRun.eval_set_id == s.id).order_by(EvalRun.created_at.desc()))
    return EvalSetDetail(
        **base.model_dump(exclude={"question_count", "last_run"}),
        question_count=len(qs),
        last_run=_run_out(db, last) if last else None,
        questions=questions,
    )


@router.patch("/eval-sets/{sid}", response_model=EvalSetOut)
def update_set(sid: uuid.UUID, body: EvalSetIn, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> EvalSet:
    s = _set(db, p, sid)
    for k, v in body.model_dump().items():
        setattr(s, k, v)
    db.commit()
    return s


def _check_doc(db: Session, p: Principal, did: uuid.UUID | None) -> None:
    if did:
        d = db.get(Document, did)
        if d is None or d.tenant_id != p.tenant_id:
            raise AppError(422, "invalid_document", "Das erwartete Dokument gehört nicht zu Ihrer Organisation.")


@router.post("/eval-sets/{sid}/questions", response_model=QuestionOut, status_code=201)
def add_question(sid: uuid.UUID, body: QuestionIn, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> EvalQuestion:
    s = _set(db, p, sid)
    _check_doc(db, p, body.expected_document_id)
    if not body.expect_no_answer and not body.expected_document_id:
        raise AppError(
            422,
            "expected_document_required",
            "Bitte ein erwartetes Quelldokument wählen.",
            [{"location": "expected_document_id", "message": "Pflichtfeld, außer bei „keine Antwort erwartet“."}],
        )
    q = EvalQuestion(eval_set_id=s.id, **body.model_dump())
    db.add(q)
    db.commit()
    return q


def _question(db: Session, p: Principal, qid: uuid.UUID) -> EvalQuestion:
    q = db.get(EvalQuestion, qid)
    if q is None:
        raise not_found("Frage")
    _set(db, p, q.eval_set_id)
    return q


@router.patch("/eval-questions/{qid}", response_model=QuestionOut)
def update_question(qid: uuid.UUID, body: QuestionIn, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> EvalQuestion:
    q = _question(db, p, qid)
    _check_doc(db, p, body.expected_document_id)
    for k, v in body.model_dump().items():
        setattr(q, k, v)
    db.commit()
    return q


@router.delete("/eval-questions/{qid}", response_model=Ok)
def delete_question(qid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> Ok:
    db.delete(_question(db, p, qid))
    db.commit()
    return Ok()


@router.get("/eval-runs", response_model=list[RunOut])
def list_runs(eval_set_id: uuid.UUID | None = None, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[RunOut]:
    stmt = select(EvalRun).where(EvalRun.tenant_id == p.tenant_id)
    if eval_set_id:
        stmt = stmt.where(EvalRun.eval_set_id == eval_set_id)
    return [_run_out(db, r) for r in db.scalars(stmt.order_by(EvalRun.created_at.desc()).limit(50)).all()]


@router.post("/eval-runs", response_model=RunOut, status_code=201)
def create_run(body: RunIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> RunOut:
    s = _set(db, p, body.eval_set_id)
    cfg = db.get(ConfigVersion, body.config_version_id) if body.config_version_id else active_config(db, p.tenant_id)
    if cfg is None or cfg.tenant_id != p.tenant_id:
        raise not_found("Konfiguration")
    run = start_run(db, p.tenant_id, s, cfg, "manual", p.id)
    audit(
        db,
        "eval.run_started",
        principal=p,
        target_type="eval_set",
        target_id=s.id,
        target_label=s.name,
        details={"config_version": cfg.version},
        request=request,
    )
    db.commit()
    return _run_out(db, run)


@router.get("/eval-runs/{rid}", response_model=RunDetail)
def get_run(rid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> RunDetail:
    r = db.get(EvalRun, rid)
    if r is None or r.tenant_id != p.tenant_id:
        raise not_found("Auswertung")
    rows = db.execute(
        select(EvalResult, EvalQuestion)
        .join(EvalQuestion, EvalQuestion.id == EvalResult.question_id)
        .where(EvalResult.run_id == r.id)
        .order_by(EvalResult.hit, EvalQuestion.created_at)
    ).all()
    titles = dict(db.execute(select(Document.id, Document.title).where(Document.tenant_id == p.tenant_id)).all())
    results = []
    for res, q in rows:
        o = ResultOut.model_validate(res)
        o.question, o.expect_no_answer = q.question, q.expect_no_answer
        o.expected_document_title = titles.get(q.expected_document_id, "") if q.expected_document_id else ""
        o.retrieved = [{**x, "title": titles.get(uuid.UUID(x["document_id"]), "")} for x in res.retrieved]
        results.append(o)
    base = evaluation.baseline_run(db, p.tenant_id, r.eval_set_id)
    return RunDetail(**_run_out(db, r).model_dump(), results=results, baseline=_run_out(db, base) if base and base.id != r.id else None)


@router.get("/configs", response_model=list[ConfigOut])
def list_configs(db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[ConfigOut]:
    active_config(db, p.tenant_id)
    db.commit()
    out = []
    for c in db.scalars(select(ConfigVersion).where(ConfigVersion.tenant_id == p.tenant_id).order_by(ConfigVersion.version.desc())).all():
        o = ConfigOut.model_validate(c)
        last = db.scalar(
            select(EvalRun).where(EvalRun.config_version_id == c.id, EvalRun.status == "done").order_by(EvalRun.created_at.desc())
        )
        o.hit_rate = last.hit_rate if last else None
        out.append(o)
    return out


@router.post("/configs", response_model=ConfigOut, status_code=201)
def propose_config(body: ConfigIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> ConfigOut:
    """A new configuration is evaluated against the golden set first; it is rejected if quality drops."""
    s = _set(db, p, body.eval_set_id)
    if body.chunk_overlap >= body.chunk_size // 2:
        raise AppError(
            422,
            "invalid_overlap",
            "Die Überlappung muss kleiner als die halbe Abschnittsgröße sein.",
            [{"location": "chunk_overlap", "message": "Zu groß für diese Abschnittsgröße."}],
        )
    active_config(db, p.tenant_id)
    nxt = (db.scalar(select(func.max(ConfigVersion.version)).where(ConfigVersion.tenant_id == p.tenant_id)) or 0) + 1
    cfg = ConfigVersion(
        tenant_id=p.tenant_id,
        version=nxt,
        chunk_size=body.chunk_size,
        chunk_overlap=body.chunk_overlap,
        top_k=body.top_k,
        min_score=body.min_score,
        note=body.note,
        status="evaluating",
        created_by=p.id,
    )
    db.add(cfg)
    db.flush()
    if evaluation.baseline_run(db, p.tenant_id, s.id) is None:
        start_run(db, p.tenant_id, s, active_config(db, p.tenant_id), "baseline", p.id)
    start_run(db, p.tenant_id, s, cfg, "config_change", p.id)
    audit(
        db,
        "config.proposed",
        principal=p,
        target_type="config",
        target_id=cfg.id,
        target_label=f"Version {cfg.version}",
        details=body.model_dump(mode="json"),
        request=request,
    )
    db.commit()
    return ConfigOut.model_validate(cfg)


@router.post("/configs/{cid}/activate", response_model=ConfigOut)
def activate_config(cid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> ConfigOut:
    cfg = db.get(ConfigVersion, cid)
    if cfg is None or cfg.tenant_id != p.tenant_id:
        raise not_found("Konfiguration")
    if cfg.status != "approved":
        raise AppError(409, "not_approved", "Nur Konfigurationen, die die Qualitätsprüfung bestanden haben, können aktiviert werden.")
    current = active_config(db, p.tenant_id)
    rechunk = (current.chunk_size, current.chunk_overlap) != (cfg.chunk_size, cfg.chunk_overlap)
    current.status = "retired"
    cfg.status, cfg.activated_at = "active", now()
    db.flush()
    if rechunk:
        for d in db.scalars(select(Document).where(Document.tenant_id == p.tenant_id, Document.status == "ready")).all():
            ingest.enqueue_index(db, d)
    audit(
        db,
        "config.activated",
        principal=p,
        target_type="config",
        target_id=cfg.id,
        target_label=f"Version {cfg.version}",
        details={"reindex": rechunk},
        request=request,
    )
    db.commit()
    return ConfigOut.model_validate(cfg)


@router.get("/quality/trend", response_model=list[TrendPoint])
def trend(eval_set_id: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[TrendPoint]:
    _set(db, p, eval_set_id)
    rows = db.execute(
        select(EvalRun, ConfigVersion)
        .join(ConfigVersion, ConfigVersion.id == EvalRun.config_version_id)
        .where(EvalRun.eval_set_id == eval_set_id, EvalRun.status == "done")
        .order_by(EvalRun.created_at)
    ).all()
    return [
        TrendPoint(
            run_id=r.id,
            at=r.finished_at or r.created_at,
            config_version=c.version,
            hit_rate=r.hit_rate or 0,
            mrr=r.mrr or 0,
            groundedness=r.groundedness or 0,
            status=c.status,
        )
        for r, c in rows
    ]
