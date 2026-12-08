"""Collections, documents, versions, permissions, ingestion status and connectors."""

import uuid
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import ANY_USER, EDITOR, Principal
from app.core.errors import AppError, not_found
from app.models import (
    Chunk,
    Collection,
    CollectionPermission,
    Connector,
    Document,
    DocumentPermission,
    DocumentVersion,
    Group,
    IngestionError,
    IngestionJob,
    Source,
    SyncRun,
)
from app.schemas.common import ORM, Ok, Page, PageParams, paginate
from app.services import ingest, storage
from app.services.audit import audit
from app.services.connectors import run_sync
from app.services.permissions import can_read_document, readable_collection_ids

router = APIRouter(prefix="/api/v1", tags=["content"])


class GroupRef(ORM):
    id: uuid.UUID
    name: str


class CollectionOut(ORM):
    id: uuid.UUID
    name: str
    description: str
    visibility: str
    pii_redaction: bool
    color: str
    document_count: int = 0
    chunk_count: int = 0
    groups: list[GroupRef] = []  # noqa: RUF012 - pydantic copies defaults


class CollectionIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field("", max_length=500)
    visibility: Literal["restricted", "public"] = "restricted"
    pii_redaction: bool = True
    color: Literal["blue", "green", "amber", "rose", "violet", "slate", "teal"] = "blue"


class PermissionsIn(BaseModel):
    group_ids: list[uuid.UUID]


class DocumentOut(ORM):
    id: uuid.UUID
    title: str
    filename: str
    mime_type: str
    language: str
    status: str
    page_count: int
    chunk_count: int
    current_version: int
    pii_redactions: int
    injection_flags: int
    collection_id: uuid.UUID
    collection_name: str = ""
    restricted: bool = False
    source_kind: str = "upload"
    created_at: datetime
    updated_at: datetime | None
    indexed_at: datetime | None


class VersionOut(ORM):
    id: uuid.UUID
    version: int
    size_bytes: int
    note: str
    created_at: datetime


class ErrorOut(ORM):
    stage: str
    message: str
    created_at: datetime


class DocumentDetail(DocumentOut):
    versions: list[VersionOut]
    permissions: list[GroupRef]
    errors: list[ErrorOut]
    collection_groups: list[GroupRef]
    collection_visibility: str


class DocumentPatch(BaseModel):
    title: str | None = Field(None, min_length=2, max_length=300)
    collection_id: uuid.UUID | None = None


class ChunkOut(ORM):
    id: uuid.UUID
    ordinal: int
    page: int
    heading: str
    content: str
    token_count: int
    flagged_injection: bool


class StatusOut(BaseModel):
    id: uuid.UUID
    status: str
    chunk_count: int
    errors: list[ErrorOut]


class IngestionStats(BaseModel):
    queued: int
    processing: int
    ready: int
    failed: int
    chunks: int
    documents: int
    last_indexed_at: datetime | None


class ConnectorOut(ORM):
    id: uuid.UUID
    kind: str
    name: str
    collection_id: uuid.UUID
    schedule: str
    enabled: bool
    last_sync_at: datetime | None
    config: dict


class ConnectorIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    collection_id: uuid.UUID
    site: str = Field("intranet/technik", max_length=120)
    schedule: Literal["manual", "daily"] = "daily"


class ConnectorPatch(BaseModel):
    enabled: bool | None = None
    schedule: Literal["manual", "daily"] | None = None


class SyncRunOut(ORM):
    id: uuid.UUID
    status: str
    added: int
    updated: int
    unchanged: int
    removed: int
    message: str
    created_at: datetime
    finished_at: datetime | None


# --- helpers ---------------------------------------------------------------------------


def _collection(db: Session, p: Principal, cid: uuid.UUID) -> Collection:
    c = db.get(Collection, cid)
    if c is None or c.tenant_id != p.tenant_id:
        raise not_found("Sammlung")
    return c


def _document(db: Session, p: Principal, did: uuid.UUID) -> Document:
    d = db.get(Document, did)
    if d is None or d.tenant_id != p.tenant_id:
        raise not_found("Dokument")
    return d


def _valid_groups(db: Session, p: Principal, ids: list[uuid.UUID]) -> list[Group]:
    groups = db.scalars(select(Group).where(Group.id.in_(ids), Group.tenant_id == p.tenant_id)).all() if ids else []
    if len(groups) != len(set(ids)):
        raise AppError(422, "invalid_group", "Mindestens eine Gruppe gehört nicht zu Ihrer Organisation.")
    return list(groups)


def _collection_groups(db: Session, cid: uuid.UUID) -> list[GroupRef]:
    gs = db.scalars(
        select(Group)
        .join(CollectionPermission, CollectionPermission.group_id == Group.id)
        .where(CollectionPermission.collection_id == cid)
        .order_by(Group.name)
    ).all()
    return [GroupRef.model_validate(g) for g in gs]


def _doc_out(db: Session, d: Document) -> DocumentOut:
    restricted = bool(db.scalar(select(func.count()).select_from(DocumentPermission).where(DocumentPermission.document_id == d.id)))
    kind = "upload"
    if d.source_id:
        src = db.get(Source, d.source_id)
        kind = src.kind if src else "upload"
    return DocumentOut(
        **{
            k: getattr(d, k)
            for k in DocumentOut.model_fields
            if hasattr(d, k) and k not in ("collection_name", "restricted", "source_kind")
        },
        collection_name=d.collection.name,
        restricted=restricted,
        source_kind=kind,
    )


# --- collections ------------------------------------------------------------------------


@router.get("/collections", response_model=list[CollectionOut])
def list_collections(db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> list[CollectionOut]:
    stmt = (
        select(Collection, func.count(func.distinct(Document.id)), func.coalesce(func.sum(Document.chunk_count), 0))
        .outerjoin(Document, Document.collection_id == Collection.id)
        .where(Collection.tenant_id == p.tenant_id)
        .group_by(Collection.id)
        .order_by(Collection.name)
    )
    if p.role not in ("admin", "redakteur"):
        stmt = stmt.where(Collection.id.in_(readable_collection_ids(db, p.id, p.tenant_id)))
    out = []
    for c, n, chunks in db.execute(stmt).all():
        o = CollectionOut.model_validate(c)
        o.document_count, o.chunk_count = n, int(chunks)
        o.groups = _collection_groups(db, c.id)
        out.append(o)
    return out


@router.post("/collections", response_model=CollectionOut, status_code=201)
def create_collection(body: CollectionIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> CollectionOut:
    c = Collection(tenant_id=p.tenant_id, **body.model_dump())
    db.add(c)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise AppError(
            409,
            "name_taken",
            "Eine Sammlung mit diesem Namen gibt es bereits.",
            [{"location": "name", "message": "Name bereits vergeben."}],
        ) from None
    audit(db, "collection.created", principal=p, target_type="collection", target_id=c.id, target_label=c.name, request=request)
    db.commit()
    return CollectionOut.model_validate(c)


@router.get("/collections/{cid}", response_model=CollectionOut)
def get_collection(cid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> CollectionOut:
    c = _collection(db, p, cid)
    o = CollectionOut.model_validate(c)
    o.document_count = db.scalar(select(func.count()).select_from(Document).where(Document.collection_id == c.id)) or 0
    o.chunk_count = int(db.scalar(select(func.coalesce(func.sum(Document.chunk_count), 0)).where(Document.collection_id == c.id)) or 0)
    o.groups = _collection_groups(db, c.id)
    return o


@router.patch("/collections/{cid}", response_model=CollectionOut)
def update_collection(
    cid: uuid.UUID, body: CollectionIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)
) -> CollectionOut:
    c = _collection(db, p, cid)
    before = c.visibility
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    audit(
        db,
        "collection.updated",
        principal=p,
        target_type="collection",
        target_id=c.id,
        target_label=c.name,
        details={"visibility": f"{before} → {c.visibility}"} if before != c.visibility else {},
        request=request,
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "name_taken", "Eine Sammlung mit diesem Namen gibt es bereits.") from None
    return get_collection(cid, db, p)


@router.delete("/collections/{cid}", response_model=Ok)
def delete_collection(cid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> Ok:
    c = _collection(db, p, cid)
    n = db.scalar(select(func.count()).select_from(Document).where(Document.collection_id == c.id)) or 0
    if n:
        raise AppError(409, "collection_not_empty", f"Die Sammlung enthält noch {n} Dokumente. Bitte zuerst verschieben oder löschen.")
    audit(db, "collection.deleted", principal=p, target_type="collection", target_id=c.id, target_label=c.name, request=request)
    db.delete(c)
    db.commit()
    return Ok()


@router.get("/collections/{cid}/permissions", response_model=list[GroupRef])
def collection_permissions(cid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[GroupRef]:
    return _collection_groups(db, _collection(db, p, cid).id)


@router.put("/collections/{cid}/permissions", response_model=list[GroupRef])
def set_collection_permissions(
    cid: uuid.UUID, body: PermissionsIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)
) -> list[GroupRef]:
    """Takes effect on the next question: retrieval joins these rows at query time, no re-indexing."""
    c = _collection(db, p, cid)
    groups = _valid_groups(db, p, body.group_ids)
    db.execute(delete(CollectionPermission).where(CollectionPermission.collection_id == c.id))
    for g in groups:
        db.add(CollectionPermission(collection_id=c.id, group_id=g.id))
    audit(
        db,
        "collection.permissions_set",
        principal=p,
        target_type="collection",
        target_id=c.id,
        target_label=c.name,
        details={"groups": [g.name for g in groups]},
        request=request,
    )
    db.commit()
    return _collection_groups(db, c.id)


# --- documents --------------------------------------------------------------------------


@router.get("/documents", response_model=Page[DocumentOut])
def list_documents(
    collection_id: uuid.UUID | None = None,
    status: str | None = None,
    sort: Literal["title", "-created_at", "created_at", "-indexed_at"] = "-created_at",
    pp: PageParams = Depends(),
    db: Session = Depends(get_db),
    p: Principal = Depends(EDITOR),
) -> dict:
    stmt = select(Document).where(Document.tenant_id == p.tenant_id)
    if collection_id:
        stmt = stmt.where(Document.collection_id == collection_id)
    if status:
        stmt = stmt.where(Document.status == status)
    if pp.q:
        like = f"%{pp.q.lower()}%"
        stmt = stmt.where(or_(func.lower(Document.title).like(like), func.lower(Document.filename).like(like)))
    order: Any = {
        "title": Document.title.asc(),
        "-created_at": Document.created_at.desc(),
        "created_at": Document.created_at.asc(),
        "-indexed_at": Document.indexed_at.desc().nulls_last(),
    }[sort]
    return paginate(db, stmt.order_by(order, Document.id), pp, mapper=lambda r: _doc_out(db, r[0]))


@router.post("/documents", response_model=DocumentOut, status_code=201)
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    collection_id: uuid.UUID = Form(...),
    title: str | None = Form(None, max_length=300),
    db: Session = Depends(get_db),
    p: Principal = Depends(EDITOR),
) -> DocumentOut:
    col = _collection(db, p, collection_id)
    data = await file.read(ingest.MAX_UPLOAD_BYTES + 1)
    doc = ingest.add_document(
        db, tenant_id=p.tenant_id, collection=col, filename=file.filename or "upload", data=data, title=title, user_id=p.id
    )
    audit(
        db,
        "document.uploaded",
        principal=p,
        target_type="document",
        target_id=doc.id,
        target_label=doc.title,
        details={"collection": col.name, "bytes": len(data)},
        request=request,
    )
    db.commit()
    db.refresh(doc)
    return _doc_out(db, doc)


@router.get("/documents/{did}", response_model=DocumentDetail)
def get_document(did: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> DocumentDetail:
    d = _document(db, p, did)
    versions = db.scalars(select(DocumentVersion).where(DocumentVersion.document_id == d.id).order_by(DocumentVersion.version.desc())).all()
    perms = db.scalars(
        select(Group).join(DocumentPermission, DocumentPermission.group_id == Group.id).where(DocumentPermission.document_id == d.id)
    ).all()
    errors = db.scalars(select(IngestionError).where(IngestionError.document_id == d.id).order_by(IngestionError.created_at.desc())).all()
    return DocumentDetail(
        **_doc_out(db, d).model_dump(),
        versions=[VersionOut.model_validate(v) for v in versions],
        permissions=[GroupRef.model_validate(g) for g in perms],
        errors=[ErrorOut.model_validate(e) for e in errors],
        collection_groups=_collection_groups(db, d.collection_id),
        collection_visibility=d.collection.visibility,
    )


@router.patch("/documents/{did}", response_model=DocumentOut)
def update_document(
    did: uuid.UUID, body: DocumentPatch, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)
) -> DocumentOut:
    d = _document(db, p, did)
    if body.title:
        d.title = body.title
    if body.collection_id and body.collection_id != d.collection_id:
        col = _collection(db, p, body.collection_id)
        d.collection_id = col.id
    audit(
        db,
        "document.updated",
        principal=p,
        target_type="document",
        target_id=d.id,
        target_label=d.title,
        details=body.model_dump(exclude_none=True, mode="json"),
        request=request,
    )
    db.commit()
    db.refresh(d)
    return _doc_out(db, d)


@router.delete("/documents/{did}", response_model=Ok)
def delete_document(did: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> Ok:
    """Deletes the document with all chunks and vectors; the audit trail keeps a record of the deletion."""
    d = _document(db, p, did)
    audit(
        db,
        "document.deleted",
        principal=p,
        target_type="document",
        target_id=d.id,
        target_label=d.title,
        details={"chunks": d.chunk_count, "collection": d.collection.name},
        request=request,
    )
    tid, docid = d.tenant_id, d.id
    db.delete(d)
    db.commit()
    storage.delete_document(tid, docid)
    return Ok()


@router.get("/documents/{did}/status", response_model=StatusOut)
def document_status(did: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> StatusOut:
    d = _document(db, p, did)
    errors = db.scalars(select(IngestionError).where(IngestionError.document_id == d.id)).all()
    return StatusOut(id=d.id, status=d.status, chunk_count=d.chunk_count, errors=[ErrorOut.model_validate(e) for e in errors])


@router.get("/documents/{did}/versions", response_model=list[VersionOut])
def document_versions(did: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[DocumentVersion]:
    d = _document(db, p, did)
    return list(
        db.scalars(select(DocumentVersion).where(DocumentVersion.document_id == d.id).order_by(DocumentVersion.version.desc())).all()
    )


@router.post("/documents/{did}/versions", response_model=DocumentOut, status_code=201)
async def upload_version(
    did: uuid.UUID,
    request: Request,
    file: UploadFile = File(...),
    note: str = Form("", max_length=300),
    db: Session = Depends(get_db),
    p: Principal = Depends(EDITOR),
) -> DocumentOut:
    d = _document(db, p, did)
    data = await file.read(ingest.MAX_UPLOAD_BYTES + 1)
    ingest.add_version(db, d, file.filename or d.filename, data, p.id, note)
    audit(
        db,
        "document.version_added",
        principal=p,
        target_type="document",
        target_id=d.id,
        target_label=d.title,
        details={"version": d.current_version},
        request=request,
    )
    db.commit()
    db.refresh(d)
    return _doc_out(db, d)


@router.get("/documents/{did}/chunks", response_model=list[ChunkOut])
def document_chunks(did: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[Chunk]:
    d = _document(db, p, did)
    return list(db.scalars(select(Chunk).where(Chunk.document_id == d.id).order_by(Chunk.ordinal)).all())


@router.get("/documents/{did}/permissions", response_model=list[GroupRef])
def document_permissions(did: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[GroupRef]:
    d = _document(db, p, did)
    gs = db.scalars(
        select(Group).join(DocumentPermission, DocumentPermission.group_id == Group.id).where(DocumentPermission.document_id == d.id)
    ).all()
    return [GroupRef.model_validate(g) for g in gs]


@router.put("/documents/{did}/permissions", response_model=list[GroupRef])
def set_document_permissions(
    did: uuid.UUID, body: PermissionsIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)
) -> list[GroupRef]:
    """Empty list = inherit from the collection. Otherwise only members of these groups may read it."""
    d = _document(db, p, did)
    groups = _valid_groups(db, p, body.group_ids)
    db.execute(delete(DocumentPermission).where(DocumentPermission.document_id == d.id))
    for g in groups:
        db.add(DocumentPermission(document_id=d.id, group_id=g.id))
    audit(
        db,
        "document.permissions_set",
        principal=p,
        target_type="document",
        target_id=d.id,
        target_label=d.title,
        details={"groups": [g.name for g in groups] or "geerbt"},
        request=request,
    )
    db.commit()
    return [GroupRef.model_validate(g) for g in groups]


@router.post("/documents/{did}/reindex", response_model=DocumentOut)
def reindex_document(did: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> DocumentOut:
    d = _document(db, p, did)
    ingest.enqueue_index(db, d)
    audit(db, "document.reindex", principal=p, target_type="document", target_id=d.id, target_label=d.title, request=request)
    db.commit()
    return _doc_out(db, d)


@router.get("/documents/{did}/file")
def download_document(did: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> Response:
    d = db.get(Document, did)
    if d is None or not ((p.role in ("admin", "redakteur") and d.tenant_id == p.tenant_id) or can_read_document(db, p.id, p.tenant_id, d)):
        raise not_found("Dokument")
    v = db.scalar(select(DocumentVersion).where(DocumentVersion.document_id == d.id, DocumentVersion.version == d.current_version))
    if v is None:
        raise not_found("Datei")
    safe = "".join(ch for ch in d.filename if ch.isalnum() or ch in "._- ") or "dokument"
    return Response(
        storage.load(v.storage_key),
        media_type=d.mime_type if d.mime_type == "application/pdf" else "application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{safe}"', "X-Content-Type-Options": "nosniff"},
    )


@router.get("/ingestion/stats", response_model=IngestionStats)
def ingestion_stats(db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> IngestionStats:
    rows = dict(db.execute(select(Document.status, func.count()).where(Document.tenant_id == p.tenant_id).group_by(Document.status)).all())
    chunks = db.scalar(select(func.count()).select_from(Chunk).where(Chunk.tenant_id == p.tenant_id)) or 0
    last = db.scalar(select(func.max(Document.indexed_at)).where(Document.tenant_id == p.tenant_id))
    return IngestionStats(
        queued=rows.get("queued", 0),
        processing=rows.get("processing", 0),
        ready=rows.get("ready", 0),
        failed=rows.get("failed", 0),
        chunks=chunks,
        documents=sum(rows.values()),
        last_indexed_at=last,
    )


class JobOut(ORM):
    id: uuid.UUID
    kind: str
    status: str
    attempts: int
    document_id: uuid.UUID | None
    created_at: datetime
    finished_at: datetime | None


@router.get("/ingestion/jobs", response_model=list[JobOut])
def ingestion_jobs(db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[IngestionJob]:
    return list(
        db.scalars(
            select(IngestionJob).where(IngestionJob.tenant_id == p.tenant_id).order_by(IngestionJob.created_at.desc()).limit(50)
        ).all()
    )


# --- connectors -----------------------------------------------------------------------------


def _connector(db: Session, p: Principal, cid: uuid.UUID) -> Connector:
    c = db.get(Connector, cid)
    if c is None or c.tenant_id != p.tenant_id:
        raise not_found("Connector")
    return c


@router.get("/connectors", response_model=list[ConnectorOut])
def list_connectors(db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[Connector]:
    return list(db.scalars(select(Connector).where(Connector.tenant_id == p.tenant_id).order_by(Connector.name)).all())


@router.post("/connectors", response_model=ConnectorOut, status_code=201)
def create_connector(body: ConnectorIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> Connector:
    col = _collection(db, p, body.collection_id)
    src = Source(tenant_id=p.tenant_id, kind="sharepoint", name=body.name)
    db.add(src)
    db.flush()
    c = Connector(
        tenant_id=p.tenant_id,
        source_id=src.id,
        kind="sharepoint",
        name=body.name,
        collection_id=col.id,
        schedule=body.schedule,
        config={"site": body.site, "simulated": True},
    )
    db.add(c)
    db.flush()
    audit(db, "connector.created", principal=p, target_type="connector", target_id=c.id, target_label=c.name, request=request)
    db.commit()
    return c


@router.patch("/connectors/{cid}", response_model=ConnectorOut)
def update_connector(
    cid: uuid.UUID, body: ConnectorPatch, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)
) -> Connector:
    c = _connector(db, p, cid)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(c, k, v)
    audit(db, "connector.updated", principal=p, target_type="connector", target_id=c.id, target_label=c.name, request=request)
    db.commit()
    return c


@router.post("/connectors/{cid}/sync", response_model=SyncRunOut)
def sync_connector(cid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> SyncRun:
    c = _connector(db, p, cid)
    run = run_sync(db, c, p.id)
    audit(
        db,
        "connector.synced",
        principal=p,
        target_type="connector",
        target_id=c.id,
        target_label=c.name,
        details={"added": run.added, "updated": run.updated, "removed": run.removed},
        request=request,
    )
    db.commit()
    return run


@router.get("/connectors/{cid}/runs", response_model=list[SyncRunOut])
def connector_runs(cid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[SyncRun]:
    c = _connector(db, p, cid)
    return list(db.scalars(select(SyncRun).where(SyncRun.connector_id == c.id).order_by(SyncRun.created_at.desc()).limit(20)).all())
