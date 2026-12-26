"""The archive picture on the start pages: which documents exist, who may read them and how often they
served as a source. Same read rules as retrieval; no person is ever part of these figures."""

import uuid
from collections import defaultdict
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import Integer, String, cast, exists, func, or_, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import ADMIN, ANY_USER, Principal
from app.models import (
    Collection,
    CollectionPermission,
    Conversation,
    Document,
    DocumentPermission,
    Group,
    GroupMember,
    Message,
    RetrievalLog,
    User,
)
from app.services.days import BERLIN, local, window
from app.services.permissions import readable_collection_ids

router = APIRouter(prefix="/api/v1", tags=["insights"])


class ArchiveGroup(BaseModel):
    id: uuid.UUID
    name: str
    members: int
    everyone: bool  # every active person of the tenant is a member


class ArchiveCollection(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    public: bool
    group_ids: list[uuid.UUID]
    documents: int
    hits: int
    daily: list[int]


class ArchiveDocument(BaseModel):
    id: uuid.UUID
    title: str
    collection_id: uuid.UUID
    status: str
    pages: int
    group_ids: list[uuid.UUID] | None  # extra restriction of this document; None = as the collection
    hits: int
    last_hit: datetime | None


class ArchiveHour(BaseModel):
    weekday: int  # 1 = Monday
    hour: int
    questions: int


class Archive(BaseModel):
    days: list[date]
    groups: list[ArchiveGroup]
    collections: list[ArchiveCollection]
    documents: list[ArchiveDocument]
    my_questions: list[int]
    questions: list[int] | None = None  # administration only, as in /analytics
    answered: list[int] | None = None
    channels: dict[str, list[int]] | None = None
    hours: list[ArchiveHour] | None = None


class LoggedQuestion(BaseModel):
    question: str
    answered: bool
    channel: str
    asked_at: datetime


@router.get("/dashboard/archive", response_model=Archive)
def archive(days: int = Query(30, ge=7, le=180), db: Session = Depends(get_db), p: Principal = Depends(ANY_USER)) -> Archive:
    """Editors see the whole archive with its groups, everybody else only what retrieval would let them read."""
    span, start = window(days)
    index = {d: i for i, d in enumerate(span)}
    editor = p.role in ("admin", "redakteur")

    cols = select(Collection).where(Collection.tenant_id == p.tenant_id).order_by(Collection.name)
    docs = select(Document.id, Document.title, Document.collection_id, Document.status, Document.page_count).where(
        Document.tenant_id == p.tenant_id
    )
    if not editor:
        readable = readable_collection_ids(db, p.id, p.tenant_id)
        mine = exists().where(
            DocumentPermission.document_id == Document.id,
            DocumentPermission.group_id == GroupMember.group_id,
            GroupMember.user_id == p.id,
        )
        cols = cols.where(Collection.id.in_(readable))
        docs = docs.where(
            Document.collection_id.in_(readable),
            Document.status == "ready",
            or_(~exists().where(DocumentPermission.document_id == Document.id), mine),
        )
    collections = db.scalars(cols).all()
    documents = db.execute(docs.order_by(Document.title)).all()

    # Citations: one row per answered question and document
    logged_on = func.date(local(RetrievalLog.created_at))
    hit = func.jsonb_array_elements(RetrievalLog.hits).table_valued("value").render_derived()
    hit_doc = hit.c.value.op("->>")("document_id")
    seen = (
        select(RetrievalLog.id.label("log_id"), logged_on.label("day"), RetrievalLog.created_at.label("at"), hit_doc.label("doc"))
        .select_from(RetrievalLog)
        .join(hit, hit_doc.is_not(None))
        .where(
            RetrievalLog.tenant_id == p.tenant_id,
            RetrievalLog.created_at >= start,
            RetrievalLog.channel != "eval",
            RetrievalLog.answered.is_(True),
        )
        .distinct()
        .subquery()
    )
    allowed = {str(d.id): d.collection_id for d in documents}
    per_doc: dict[str, tuple[int, datetime]] = {
        doc: (n, last)
        for doc, n, last in db.execute(select(seen.c.doc, func.count(), func.max(seen.c.at)).group_by(seen.c.doc)).all()
        if doc in allowed
    }
    per_col: dict[uuid.UUID, list[int]] = defaultdict(lambda: [0] * days)
    rows = db.execute(
        select(Document.collection_id, seen.c.day, func.count(func.distinct(seen.c.log_id)))
        .join(Document, cast(Document.id, String) == seen.c.doc)
        .where(Document.id.in_([d.id for d in documents]))
        .group_by(Document.collection_id, seen.c.day)
    ).all()
    for col_id, day, n in rows:
        if day in index:
            per_col[col_id][index[day]] = n

    group_rows = db.execute(
        select(Group.id, Group.name, func.count(User.id))
        .outerjoin(GroupMember, GroupMember.group_id == Group.id)
        .outerjoin(User, (User.id == GroupMember.user_id) & User.is_active.is_(True))
        .where(Group.tenant_id == p.tenant_id)
        .group_by(Group.id, Group.name)
        .order_by(Group.name)
    ).all()
    people = db.scalar(select(func.count()).select_from(User).where(User.tenant_id == p.tenant_id, User.is_active.is_(True))) or 0
    if not editor:
        own = set(db.scalars(select(GroupMember.group_id).where(GroupMember.user_id == p.id)).all())
        group_rows = [g for g in group_rows if g[0] in own]
    known = {g[0] for g in group_rows}

    col_groups: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for cid, gid in db.execute(
        select(CollectionPermission.collection_id, CollectionPermission.group_id).where(
            CollectionPermission.collection_id.in_([c.id for c in collections])
        )
    ).all():
        if gid in known:
            col_groups[cid].append(gid)
    doc_groups: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for did, gid in db.execute(
        select(DocumentPermission.document_id, DocumentPermission.group_id).where(
            DocumentPermission.document_id.in_([d.id for d in documents])
        )
    ).all():
        if gid in known:
            doc_groups[did].append(gid)
    in_collection: dict[uuid.UUID, int] = defaultdict(int)
    for d in documents:
        in_collection[d.collection_id] += 1

    asked_on = func.date(local(Message.created_at))
    my_questions = [0] * days
    for day, n in db.execute(
        select(asked_on, func.count())
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(Conversation.user_id == p.id, Message.role == "user", Message.created_at >= start)
        .group_by(asked_on)
    ).all():
        if day in index:
            my_questions[index[day]] = n

    out = Archive(
        days=span,
        groups=[ArchiveGroup(id=i, name=name, members=n, everyone=n > 0 and n >= people) for i, name, n in group_rows],
        collections=[
            ArchiveCollection(
                id=c.id,
                name=c.name,
                description=c.description,
                public=c.visibility == "public",
                group_ids=col_groups[c.id],
                documents=in_collection[c.id],
                hits=sum(per_col[c.id]),
                daily=per_col[c.id],
            )
            for c in collections
        ],
        documents=[
            ArchiveDocument(
                id=d.id,
                title=d.title,
                collection_id=d.collection_id,
                status=d.status,
                pages=d.page_count,
                group_ids=doc_groups.get(d.id),
                hits=per_doc[str(d.id)][0] if str(d.id) in per_doc else 0,
                last_hit=per_doc[str(d.id)][1] if str(d.id) in per_doc else None,
            )
            for d in documents
        ],
        my_questions=my_questions,
    )
    if p.role == "admin":
        logs = (RetrievalLog.tenant_id == p.tenant_id, RetrievalLog.created_at >= start, RetrievalLog.channel != "eval")
        questions, answered = [0] * days, [0] * days
        channels: dict[str, list[int]] = {}
        for day, channel, n, a in db.execute(
            select(logged_on, RetrievalLog.channel, func.count(), func.sum(cast(RetrievalLog.answered, Integer)))
            .where(*logs)
            .group_by(logged_on, RetrievalLog.channel)
        ).all():
            if day not in index:
                continue
            i = index[day]
            questions[i] += n
            answered[i] += int(a or 0)
            channels.setdefault(channel, [0] * days)[i] = n
        wall = local(RetrievalLog.created_at)
        weekday, hour = func.extract("isodow", wall), func.extract("hour", wall)
        out.questions, out.answered, out.channels = questions, answered, channels
        out.hours = [
            ArchiveHour(weekday=int(w), hour=int(h), questions=n)
            for w, h, n in db.execute(select(weekday, hour, func.count()).where(*logs).group_by(weekday, hour)).all()
        ]
    return out


@router.get("/analytics/questions", response_model=list[LoggedQuestion])
def logged_questions(
    days: int = Query(30, ge=1, le=365),
    day: date | None = None,
    document_id: uuid.UUID | None = None,
    db: Session = Depends(get_db),
    p: Principal = Depends(ADMIN),
) -> list[LoggedQuestion]:
    """The single questions behind a day or a document. The log holds no person, so none can be shown."""
    stmt = select(RetrievalLog).where(RetrievalLog.tenant_id == p.tenant_id, RetrievalLog.channel != "eval")
    if day:
        start = datetime.combine(day, time.min, BERLIN)
        stmt = stmt.where(RetrievalLog.created_at >= start, RetrievalLog.created_at < start + timedelta(days=1))
    else:
        stmt = stmt.where(RetrievalLog.created_at >= window(days)[1])
    if document_id:
        stmt = stmt.where(RetrievalLog.answered.is_(True), RetrievalLog.hits.contains([{"document_id": str(document_id)}]))
    rows = db.scalars(stmt.order_by(RetrievalLog.created_at.desc()).limit(60)).all()
    return [LoggedQuestion(question=r.question, answered=r.answered, channel=r.channel, asked_at=r.created_at) for r in rows]
