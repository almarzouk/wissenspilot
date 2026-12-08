"""SharePoint connector against a simulated tenant (no Microsoft account needed for the demo).

The sync logic is the real part: compare remote items with local documents by external id and
content hash, then add, update (new version) or remove.
"""

import hashlib
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Collection, Connector, Document, SyncRun, now

from . import ingest
from .sharepoint_sim import list_items


def run_sync(db: Session, connector: Connector, user_id: uuid.UUID | None) -> SyncRun:
    if not connector.enabled:
        raise AppError(409, "connector_disabled", "Der Connector ist deaktiviert.")
    run = SyncRun(connector_id=connector.id, status="running")
    db.add(run)
    db.flush()
    col = db.get(Collection, connector.collection_id)
    assert col is not None
    remote = {item["id"]: item for item in list_items(str(connector.config.get("site", "")))}
    local = {
        d.external_ref: d for d in db.scalars(select(Document).where(Document.source_id == connector.source_id)).all() if d.external_ref
    }
    for ext_id, item in remote.items():
        data = item["html"].encode()
        digest = hashlib.sha256(data).hexdigest()
        doc = local.get(ext_id)
        if doc is None:
            try:
                ingest.add_document(
                    db,
                    tenant_id=connector.tenant_id,
                    collection=col,
                    filename=f"{ext_id}.html",
                    data=data,
                    title=item["title"],
                    user_id=user_id,
                    source_id=connector.source_id,
                    external_ref=ext_id,
                )
                run.added += 1
            except AppError as e:
                run.message += f"{item['title']}: {e.detail}\n"
        elif doc.content_hash != digest:
            ingest.add_version(db, doc, f"{ext_id}.html", data, user_id, note="SharePoint-Synchronisierung")
            run.updated += 1
        else:
            run.unchanged += 1
    for ext_id, doc in local.items():
        if ext_id not in remote:
            db.delete(doc)
            run.removed += 1
    run.status = "done"
    run.finished_at = now()
    connector.last_sync_at = now()
    db.flush()
    return run
