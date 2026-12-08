"""Users, groups, roles and API keys of one tenant (role: admin)."""

import secrets
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import ADMIN, EDITOR, Principal
from app.core.errors import AppError, not_found
from app.core.security import hash_password, new_token, sha256
from app.models import ROLES, ApiKey, Group, GroupMember, RefreshToken, Role, User, now
from app.schemas.common import ORM, Ok, Page, PageParams, paginate
from app.services.audit import audit

router = APIRouter(prefix="/api/v1", tags=["admin"])


class RoleOut(ORM):
    key: str
    label: str
    description: str


class GroupBrief(ORM):
    id: uuid.UUID
    name: str


class UserOut(ORM):
    id: uuid.UUID
    email: str
    first_name: str
    last_name: str
    department: str
    job_title: str
    role: str
    is_active: bool
    is_demo: bool
    last_login_at: datetime | None
    created_at: datetime


class UserDetail(UserOut):
    groups: list[GroupBrief]


class UserIn(BaseModel):
    email: EmailStr
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    department: str = Field("", max_length=80)
    job_title: str = Field("", max_length=120)
    role: str = Field(pattern="^(admin|redakteur|support|mitarbeiter)$")
    group_ids: list[uuid.UUID] = []


class UserPatch(BaseModel):
    first_name: str | None = Field(None, min_length=1, max_length=80)
    last_name: str | None = Field(None, min_length=1, max_length=80)
    department: str | None = Field(None, max_length=80)
    job_title: str | None = Field(None, max_length=120)
    role: str | None = Field(None, pattern="^(admin|redakteur|support|mitarbeiter)$")
    is_active: bool | None = None
    group_ids: list[uuid.UUID] | None = None


class UserCreated(BaseModel):
    user: UserOut
    initial_password: str


class GroupOut(ORM):
    id: uuid.UUID
    name: str
    description: str
    member_count: int = 0
    collection_count: int = 0


class GroupDetail(GroupOut):
    members: list[UserOut]


class GroupIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field("", max_length=300)


class MembersIn(BaseModel):
    user_ids: list[uuid.UUID]


class ApiKeyOut(ORM):
    id: uuid.UUID
    name: str
    prefix: str
    owner_id: uuid.UUID
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None
    request_count: int


class ApiKeyIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class ApiKeyCreated(BaseModel):
    key: ApiKeyOut
    secret: str


def _user(db: Session, p: Principal, uid: uuid.UUID) -> User:
    u = db.get(User, uid)
    if u is None or u.tenant_id != p.tenant_id:
        raise not_found("Benutzer")
    return u


def _groups_for(db: Session, p: Principal, ids: list[uuid.UUID]) -> list[Group]:
    if not ids:
        return []
    groups = db.scalars(select(Group).where(Group.id.in_(ids), Group.tenant_id == p.tenant_id)).all()
    if len(groups) != len(set(ids)):
        raise AppError(422, "invalid_group", "Mindestens eine Gruppe gehört nicht zu Ihrer Organisation.")
    return list(groups)


def _detail(db: Session, u: User) -> UserDetail:
    groups = db.scalars(
        select(Group).join(GroupMember, GroupMember.group_id == Group.id).where(GroupMember.user_id == u.id).order_by(Group.name)
    ).all()
    return UserDetail(**UserOut.model_validate(u).model_dump(), groups=[GroupBrief.model_validate(g) for g in groups])


@router.get("/roles", response_model=list[RoleOut])
def roles(db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> list[Role]:
    return sorted(db.scalars(select(Role)).all(), key=lambda r: ROLES.index(r.key))


@router.get("/users", response_model=Page[UserOut])
def list_users(
    role: str | None = None,
    group_id: uuid.UUID | None = None,
    active: bool | None = None,
    pp: PageParams = Depends(),
    db: Session = Depends(get_db),
    p: Principal = Depends(ADMIN),
) -> dict:
    stmt = select(User).where(User.tenant_id == p.tenant_id)
    if pp.q:
        like = f"%{pp.q.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(User.email).like(like),
                func.lower(User.first_name + " " + User.last_name).like(like),
                func.lower(User.department).like(like),
            )
        )
    if role:
        stmt = stmt.where(User.role == role)
    if active is not None:
        stmt = stmt.where(User.is_active.is_(active))
    if group_id:
        stmt = stmt.where(User.id.in_(select(GroupMember.user_id).where(GroupMember.group_id == group_id)))
    return paginate(db, stmt.order_by(User.last_name, User.first_name), pp)


@router.post("/users", response_model=UserCreated, status_code=201)
def create_user(body: UserIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> UserCreated:
    groups = _groups_for(db, p, body.group_ids)
    password = secrets.token_urlsafe(12)
    u = User(
        tenant_id=p.tenant_id,
        email=body.email.lower(),
        first_name=body.first_name,
        last_name=body.last_name,
        department=body.department,
        job_title=body.job_title,
        role=body.role,
        password_hash=hash_password(password),
    )
    db.add(u)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise AppError(
            409, "email_taken", "Diese E-Mail-Adresse ist bereits vergeben.", [{"location": "email", "message": "Bereits vergeben."}]
        ) from None
    for g in groups:
        db.add(GroupMember(group_id=g.id, user_id=u.id))
    audit(
        db, "user.created", principal=p, target_type="user", target_id=u.id, target_label=u.email, details={"role": u.role}, request=request
    )
    db.commit()
    return UserCreated(user=UserOut.model_validate(u), initial_password=password)


@router.get("/users/{uid}", response_model=UserDetail)
def get_user(uid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> UserDetail:
    return _detail(db, _user(db, p, uid))


@router.patch("/users/{uid}", response_model=UserDetail)
def update_user(
    uid: uuid.UUID, body: UserPatch, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)
) -> UserDetail:
    u = _user(db, p, uid)
    data = body.model_dump(exclude_unset=True)
    if u.id == p.id and (data.get("role") not in (None, "admin") or data.get("is_active") is False):
        raise AppError(422, "self_lockout", "Sie können sich nicht selbst die Administration entziehen oder sperren.")
    group_ids = data.pop("group_ids", None)
    for k, v in data.items():
        setattr(u, k, v)
    if group_ids is not None:
        groups = _groups_for(db, p, group_ids)
        db.execute(delete(GroupMember).where(GroupMember.user_id == u.id))
        for g in groups:
            db.add(GroupMember(group_id=g.id, user_id=u.id))
    if data.get("is_active") is False:
        db.execute(update(RefreshToken).where(RefreshToken.user_id == u.id).values(revoked_at=now()))
    audit(
        db,
        "user.updated",
        principal=p,
        target_type="user",
        target_id=u.id,
        target_label=u.email,
        details={k: str(v) for k, v in body.model_dump(exclude_unset=True).items()},
        request=request,
    )
    db.commit()
    return _detail(db, u)


@router.post("/users/{uid}/reset-password", response_model=UserCreated)
def reset_password(uid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> UserCreated:
    u = _user(db, p, uid)
    password = secrets.token_urlsafe(12)
    u.password_hash = hash_password(password)
    db.execute(update(RefreshToken).where(RefreshToken.user_id == u.id).values(revoked_at=now()))
    audit(db, "user.password_reset", principal=p, target_type="user", target_id=u.id, target_label=u.email, request=request)
    db.commit()
    return UserCreated(user=UserOut.model_validate(u), initial_password=password)


# --- groups ---------------------------------------------------------------------------


def _group(db: Session, p: Principal, gid: uuid.UUID) -> Group:
    g = db.get(Group, gid)
    if g is None or g.tenant_id != p.tenant_id:
        raise not_found("Gruppe")
    return g


@router.get("/groups", response_model=list[GroupOut])
def list_groups(db: Session = Depends(get_db), p: Principal = Depends(EDITOR)) -> list[GroupOut]:
    from app.models import CollectionPermission

    members = func.count(func.distinct(GroupMember.user_id))
    rows = db.execute(
        select(Group, members, func.count(func.distinct(CollectionPermission.collection_id)))
        .outerjoin(GroupMember, GroupMember.group_id == Group.id)
        .outerjoin(CollectionPermission, CollectionPermission.group_id == Group.id)
        .where(Group.tenant_id == p.tenant_id)
        .group_by(Group.id)
        .order_by(Group.name)
    ).all()
    return [
        GroupOut(**GroupBrief.model_validate(g).model_dump(), description=g.description, member_count=m, collection_count=c)
        for g, m, c in rows
    ]


@router.post("/groups", response_model=GroupOut, status_code=201)
def create_group(body: GroupIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> GroupOut:
    g = Group(tenant_id=p.tenant_id, name=body.name.strip(), description=body.description)
    db.add(g)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise AppError(
            409, "name_taken", "Eine Gruppe mit diesem Namen gibt es bereits.", [{"location": "name", "message": "Name bereits vergeben."}]
        ) from None
    audit(db, "group.created", principal=p, target_type="group", target_id=g.id, target_label=g.name, request=request)
    db.commit()
    return GroupOut(id=g.id, name=g.name, description=g.description)


@router.get("/groups/{gid}", response_model=GroupDetail)
def get_group(gid: uuid.UUID, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> GroupDetail:
    g = _group(db, p, gid)
    members = db.scalars(
        select(User).join(GroupMember, GroupMember.user_id == User.id).where(GroupMember.group_id == g.id).order_by(User.last_name)
    ).all()
    return GroupDetail(
        id=g.id, name=g.name, description=g.description, member_count=len(members), members=[UserOut.model_validate(m) for m in members]
    )


@router.patch("/groups/{gid}", response_model=GroupOut)
def update_group(gid: uuid.UUID, body: GroupIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> GroupOut:
    g = _group(db, p, gid)
    g.name, g.description = body.name.strip(), body.description
    audit(db, "group.updated", principal=p, target_type="group", target_id=g.id, target_label=g.name, request=request)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "name_taken", "Eine Gruppe mit diesem Namen gibt es bereits.") from None
    return GroupOut(id=g.id, name=g.name, description=g.description)


@router.delete("/groups/{gid}", response_model=Ok)
def delete_group(gid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> Ok:
    g = _group(db, p, gid)
    audit(db, "group.deleted", principal=p, target_type="group", target_id=g.id, target_label=g.name, request=request)
    db.delete(g)
    db.commit()
    return Ok()


@router.put("/groups/{gid}/members", response_model=GroupDetail)
def set_members(
    gid: uuid.UUID, body: MembersIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)
) -> GroupDetail:
    g = _group(db, p, gid)
    ids = set(body.user_ids)
    valid = set(db.scalars(select(User.id).where(User.id.in_(ids), User.tenant_id == p.tenant_id)).all())
    if valid != ids:
        raise AppError(422, "invalid_user", "Mindestens ein Benutzer gehört nicht zu Ihrer Organisation.")
    db.execute(delete(GroupMember).where(GroupMember.group_id == g.id))
    for uid in ids:
        db.add(GroupMember(group_id=g.id, user_id=uid))
    audit(
        db,
        "group.members_set",
        principal=p,
        target_type="group",
        target_id=g.id,
        target_label=g.name,
        details={"count": len(ids)},
        request=request,
    )
    db.commit()
    return get_group(gid, db, p)


@router.post("/groups/{gid}/members/{uid}", response_model=Ok)
def add_member(gid: uuid.UUID, uid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> Ok:
    g = _group(db, p, gid)
    u = _user(db, p, uid)
    if db.get(GroupMember, (g.id, u.id)) is None:
        db.add(GroupMember(group_id=g.id, user_id=u.id))
        audit(
            db,
            "group.member_added",
            principal=p,
            target_type="group",
            target_id=g.id,
            target_label=g.name,
            details={"user": u.email},
            request=request,
        )
        db.commit()
    return Ok()


@router.delete("/groups/{gid}/members/{uid}", response_model=Ok)
def remove_member(gid: uuid.UUID, uid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> Ok:
    g = _group(db, p, gid)
    u = _user(db, p, uid)
    db.execute(delete(GroupMember).where(GroupMember.group_id == g.id, GroupMember.user_id == u.id))
    audit(
        db,
        "group.member_removed",
        principal=p,
        target_type="group",
        target_id=g.id,
        target_label=g.name,
        details={"user": u.email},
        request=request,
    )
    db.commit()
    return Ok()


# --- API keys --------------------------------------------------------------------------


@router.get("/api-keys", response_model=list[ApiKeyOut])
def list_keys(db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> list[ApiKey]:
    return list(db.scalars(select(ApiKey).where(ApiKey.tenant_id == p.tenant_id).order_by(ApiKey.created_at.desc())).all())


@router.post("/api-keys", response_model=ApiKeyCreated, status_code=201)
def create_key(body: ApiKeyIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> ApiKeyCreated:
    secret = new_token("wp_")
    k = ApiKey(tenant_id=p.tenant_id, owner_id=p.id, name=body.name, prefix=secret[:10], key_hash=sha256(secret))
    db.add(k)
    db.flush()
    audit(db, "api_key.created", principal=p, target_type="api_key", target_id=k.id, target_label=k.name, request=request)
    db.commit()
    return ApiKeyCreated(key=ApiKeyOut.model_validate(k), secret=secret)


@router.delete("/api-keys/{kid}", response_model=Ok)
def revoke_key(kid: uuid.UUID, request: Request, db: Session = Depends(get_db), p: Principal = Depends(ADMIN)) -> Ok:
    k = db.get(ApiKey, kid)
    if k is None or k.tenant_id != p.tenant_id:
        raise not_found("API-Schlüssel")
    k.revoked_at = k.revoked_at or now()
    audit(db, "api_key.revoked", principal=p, target_type="api_key", target_id=k.id, target_label=k.name, request=request)
    db.commit()
    return Ok()
