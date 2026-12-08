"""Indexing pipeline: extract (with page numbers) → redact PII → flag injections → chunk → embed → store."""

import hashlib
import logging
import uuid
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.models import (
    Chunk,
    Collection,
    Document,
    DocumentVersion,
    IngestionError,
    IngestionJob,
    now,
)

from . import storage
from .config import active_config
from .embedding import get_embedder
from .textproc import (
    EXTENSIONS,
    ExtractionError,
    chunk_pages,
    detect_language,
    extract_pages,
    looks_like_injection,
    redact_pii,
    sniff_mime,
)

log = logging.getLogger("wissenspilot.ingest")
MAX_UPLOAD_BYTES = 15 * 1024 * 1024


def _ext(filename: str) -> str:
    return "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


def add_document(
    db: Session,
    *,
    tenant_id: uuid.UUID,
    collection: Collection,
    filename: str,
    data: bytes,
    title: str | None,
    user_id: uuid.UUID | None,
    source_id: uuid.UUID | None = None,
    external_ref: str | None = None,
    enqueue: bool = True,
) -> Document:
    if len(data) > MAX_UPLOAD_BYTES:
        raise AppError(413, "file_too_large", "Die Datei ist größer als 15 MB.")
    if not data:
        raise AppError(422, "empty_file", "Die Datei ist leer.")
    mime = sniff_mime(filename, data)
    if mime is None:
        raise AppError(
            415, "unsupported_type", f"Unterstützt werden {', '.join(sorted(set(EXTENSIONS)))}; Inhalt und Endung müssen passen."
        )
    digest = hashlib.sha256(data).hexdigest()
    dup = db.scalar(select(Document).where(Document.tenant_id == tenant_id, Document.content_hash == digest))
    if dup is not None:
        raise AppError(409, "duplicate_document", f"Dieses Dokument ist bereits vorhanden: „{dup.title}“.")
    doc = Document(
        tenant_id=tenant_id,
        collection_id=collection.id,
        source_id=source_id,
        external_ref=external_ref,
        title=(title or filename.rsplit(".", 1)[0]).strip()[:300],
        filename=filename[:300],
        mime_type=mime,
        status="queued",
        content_hash=digest,
        uploaded_by=user_id,
    )
    db.add(doc)
    db.flush()
    key = storage.save(tenant_id, doc.id, 1, data, _ext(filename))
    db.add(DocumentVersion(document_id=doc.id, version=1, storage_key=key, size_bytes=len(data), content_hash=digest, created_by=user_id))
    if enqueue:
        enqueue_index(db, doc)
    return doc


def add_version(db: Session, doc: Document, filename: str, data: bytes, user_id: uuid.UUID | None, note: str = "") -> None:
    mime = sniff_mime(filename, data)
    if mime is None:
        raise AppError(415, "unsupported_type", "Dateityp wird nicht unterstützt oder passt nicht zur Endung.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise AppError(413, "file_too_large", "Die Datei ist größer als 15 MB.")
    digest = hashlib.sha256(data).hexdigest()
    if digest == doc.content_hash:
        raise AppError(409, "unchanged", "Die neue Version ist identisch mit der aktuellen.")
    doc.current_version += 1
    key = storage.save(doc.tenant_id, doc.id, doc.current_version, data, _ext(filename))
    db.add(
        DocumentVersion(
            document_id=doc.id,
            version=doc.current_version,
            storage_key=key,
            size_bytes=len(data),
            content_hash=digest,
            note=note[:300],
            created_by=user_id,
        )
    )
    doc.content_hash = digest
    doc.mime_type = mime
    doc.filename = filename[:300]
    doc.updated_at = now()
    enqueue_index(db, doc)


def enqueue_index(db: Session, doc: Document) -> None:
    doc.status = "queued"
    db.add(IngestionJob(tenant_id=doc.tenant_id, kind="index", document_id=doc.id))
    db.flush()
    if get_settings().ingest_inline:
        index_document(db, doc)


def index_document(db: Session, doc: Document, chunk_size: int | None = None, overlap: int | None = None) -> None:
    """(Re-)index the current version of a document. Errors are stored on the document, not raised."""
    cfg = active_config(db, doc.tenant_id)
    version = db.scalar(
        select(DocumentVersion).where(DocumentVersion.document_id == doc.id, DocumentVersion.version == doc.current_version)
    )
    if version is None:
        _fail(db, doc, "extract", "Keine Dateiversion gefunden.")
        return
    doc.status = "processing"
    db.flush()
    try:
        pages: list[dict[str, Any]] = extract_pages(storage.load(version.storage_key), doc.mime_type)
    except (ExtractionError, OSError) as e:
        _fail(db, doc, "extract", str(e))
        return
    collection = db.get(Collection, doc.collection_id)
    redactions = 0
    if collection is None or collection.pii_redaction:
        for p in pages:
            p["text"], n = redact_pii(str(p["text"]))
            redactions += n
    version.pages = pages
    drafts = chunk_pages(pages, doc.title, chunk_size or cfg.chunk_size, overlap if overlap is not None else cfg.chunk_overlap)
    seen: set[str] = set()
    unique = []
    for d in drafts:
        if d.content_hash not in seen:  # drop repeated boilerplate (headers/footers)
            seen.add(d.content_hash)
            unique.append(d)
    if not unique:
        _fail(db, doc, "chunk", "Es konnten keine Textabschnitte gebildet werden.")
        return
    try:
        vectors = get_embedder().embed([f"{doc.title}. {d.heading}. {d.content}" for d in unique])
    except Exception as e:
        log.exception("embedding failed")
        _fail(db, doc, "embed", f"Einbettung fehlgeschlagen: {e}")
        return
    db.execute(delete(Chunk).where(Chunk.document_id == doc.id))
    flags = 0
    for i, (d, v) in enumerate(zip(unique, vectors, strict=True)):
        flagged = looks_like_injection(d.content)
        flags += flagged
        db.add(
            Chunk(
                tenant_id=doc.tenant_id,
                document_id=doc.id,
                version=doc.current_version,
                ordinal=i,
                page=d.page,
                heading=d.heading,
                content=d.content,
                char_start=d.char_start,
                char_end=d.char_end,
                content_hash=d.content_hash,
                token_count=d.token_count,
                flagged_injection=flagged,
                embedding=v,
            )
        )
    db.execute(delete(IngestionError).where(IngestionError.document_id == doc.id))
    doc.status = "ready"
    doc.page_count = len(pages)
    doc.chunk_count = len(unique)
    doc.language = detect_language(" ".join(str(p["text"]) for p in pages))
    doc.pii_redactions = redactions
    doc.injection_flags = flags
    doc.indexed_at = now()
    db.flush()


def _fail(db: Session, doc: Document, stage: str, message: str) -> None:
    doc.status = "failed"
    db.add(IngestionError(document_id=doc.id, stage=stage, message=message[:2000]))
    db.flush()


def claim_job(db: Session) -> IngestionJob | None:
    job = db.scalar(
        select(IngestionJob)
        .where(IngestionJob.status == "queued")
        .order_by(IngestionJob.created_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if job:
        job.status = "running"
        job.started_at = now()
        job.attempts += 1
        db.commit()
    return job
