"""Python-side read check, mirroring the SQL filter in retrieval.py (used for previews and downloads)."""

import uuid

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.models import Collection, CollectionPermission, Document, DocumentPermission, GroupMember


def can_read_collection(db: Session, user_id: uuid.UUID, col: Collection) -> bool:
    if col.visibility == "public":
        return True
    return bool(
        db.scalar(
            select(
                exists().where(
                    CollectionPermission.collection_id == col.id,
                    CollectionPermission.group_id == GroupMember.group_id,
                    GroupMember.user_id == user_id,
                )
            )
        )
    )


def can_read_document(db: Session, user_id: uuid.UUID, tenant_id: uuid.UUID, doc: Document) -> bool:
    if doc.tenant_id != tenant_id:
        return False
    col = db.get(Collection, doc.collection_id)
    if col is None or not can_read_collection(db, user_id, col):
        return False
    restricted = db.scalar(select(exists().where(DocumentPermission.document_id == doc.id)))
    if not restricted:
        return True
    return bool(
        db.scalar(
            select(
                exists().where(
                    DocumentPermission.document_id == doc.id,
                    DocumentPermission.group_id == GroupMember.group_id,
                    GroupMember.user_id == user_id,
                )
            )
        )
    )


def readable_collection_ids(db: Session, user_id: uuid.UUID, tenant_id: uuid.UUID) -> list[uuid.UUID]:
    public = select(Collection.id).where(Collection.tenant_id == tenant_id, Collection.visibility == "public")
    granted = (
        select(CollectionPermission.collection_id)
        .join(GroupMember, GroupMember.group_id == CollectionPermission.group_id)
        .join(Collection, Collection.id == CollectionPermission.collection_id)
        .where(GroupMember.user_id == user_id, Collection.tenant_id == tenant_id)
    )
    return list(set(db.scalars(public).all()) | set(db.scalars(granted).all()))
