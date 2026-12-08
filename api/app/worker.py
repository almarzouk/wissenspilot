"""Background worker: indexing and evaluation jobs from the Postgres queue, plus daily housekeeping
(demo reset, retention purge, connector syncs). Runs as its own process so heavy indexing never
slows down the chat API."""

import logging
import signal
import time
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import _factory
from app.models import (
    AppState,
    AuditEvent,
    Connector,
    Conversation,
    Document,
    EvalRun,
    IngestionJob,
    RetentionPolicy,
    RetrievalLog,
    WidgetSession,
    now,
)
from app.services import evaluation, ingest
from app.services.connectors import run_sync
from app.services.embedding import get_embedder

log = logging.getLogger("wissenspilot.worker")
BERLIN = ZoneInfo("Europe/Berlin")
_stop = False


def _handle(*_: object) -> None:
    global _stop
    _stop = True


def process_one(db: Session) -> bool:
    job = ingest.claim_job(db)
    if job is None:
        return False
    try:
        if job.kind == "index" and job.document_id:
            doc = db.get(Document, job.document_id)
            if doc is not None:
                ingest.index_document(db, doc)
        elif job.kind == "eval":
            run = db.get(EvalRun, uuid.UUID(job.payload["run_id"]))
            if run is not None:
                evaluation.execute_run(db, run)
        job.status = "done"
    except Exception as e:
        log.exception("job %s failed", job.id)
        db.rollback()
        job = db.get(IngestionJob, job.id)  # type: ignore[assignment]
        assert job is not None
        job.status = "failed" if job.attempts >= 3 else "queued"
        if job.kind == "eval":
            run = db.get(EvalRun, uuid.UUID(job.payload["run_id"]))
            if run is not None and job.status == "failed":
                run.status, run.error = "failed", str(e)[:500]
    job.finished_at = now()
    db.commit()
    return True


def _once_per_day(db: Session, key: str, at: str) -> bool:
    """True once per Berlin day after the given HH:MM; guarded by a row lock so only one worker runs it."""
    local = datetime.now(BERLIN)
    hh, mm = (int(x) for x in at.split(":"))
    if (local.hour, local.minute) < (hh, mm):
        return False
    today = local.date().isoformat()
    row = db.scalar(select(AppState).where(AppState.key == key).with_for_update())
    if row is not None and row.value == today:
        db.rollback()
        return False
    if row is None:
        db.add(AppState(key=key, value=today))
    else:
        row.value = today
    db.commit()
    return True


def purge_expired(db: Session) -> None:
    for pol in db.scalars(select(RetentionPolicy)).all():
        t = pol.tenant_id
        db.execute(
            delete(Conversation).where(Conversation.tenant_id == t, Conversation.created_at < now() - timedelta(days=pol.conversation_days))
        )
        db.execute(
            delete(WidgetSession).where(WidgetSession.tenant_id == t, WidgetSession.created_at < now() - timedelta(days=pol.widget_days))
        )
        db.execute(
            delete(RetrievalLog).where(
                RetrievalLog.tenant_id == t, RetrievalLog.created_at < now() - timedelta(days=pol.retrieval_log_days)
            )
        )
        db.execute(delete(AuditEvent).where(AuditEvent.tenant_id == t, AuditEvent.created_at < now() - timedelta(days=pol.audit_days)))
    db.execute(text("DELETE FROM refresh_tokens WHERE expires_at < now() - interval '1 day'"))
    db.execute(delete(IngestionJob).where(IngestionJob.status == "done", IngestionJob.created_at < now() - timedelta(days=14)))
    db.commit()


def housekeeping(db: Session) -> None:
    s = get_settings()
    if s.demo_mode and _once_per_day(db, "demo_reset", s.demo_reset_time):
        from app.seed.seeder import seed

        log.info("nightly demo reset")
        seed(db)
    if _once_per_day(db, "retention_purge", "02:15"):
        purge_expired(db)
    if _once_per_day(db, "connector_sync", "05:00"):
        for c in db.scalars(select(Connector).where(Connector.enabled.is_(True), Connector.schedule == "daily")).all():
            run_sync(db, c, None)
        db.commit()


def main() -> None:
    signal.signal(signal.SIGTERM, _handle)
    signal.signal(signal.SIGINT, _handle)
    logging.basicConfig(level=get_settings().log_level)
    get_embedder()  # load the model once at start
    log.info("worker started")
    last_house = 0.0
    while not _stop:
        db = _factory()()
        try:
            busy = process_one(db)
            if time.monotonic() - last_house > 60:
                housekeeping(db)
                last_house = time.monotonic()
        except Exception:
            log.exception("worker loop error")
            db.rollback()
            busy = False
        finally:
            db.close()
        if not busy:
            time.sleep(1.5)


if __name__ == "__main__":
    main()
