import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import ANY_USER, Principal, client_ip
from app.core.errors import AppError
from app.core.ratelimit import limiter
from app.core.security import (
    ACCESS_COOKIE,
    ACCESS_TTL,
    REFRESH_COOKIE,
    REFRESH_TTL,
    create_access_token,
    hash_password,
    new_token,
    sha256,
    verify_password,
)
from app.models import Group, GroupMember, RefreshToken, User, now
from app.schemas.common import Ok
from app.services.audit import audit

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

CAPABILITIES = {
    "mitarbeiter": ["chat"],
    "support": ["chat", "inbox", "articles"],
    "redakteur": ["chat", "content", "quality", "articles"],
    "admin": ["chat", "content", "quality", "inbox", "articles", "analytics", "usage", "users", "widget", "audit", "settings"],
}

DEMO_ACCOUNTS = {
    "admin": "demo.admin@brakmann.example",
    "redaktion": "demo.redaktion@brakmann.example",
    "support": "demo.support@brakmann.example",
    "personal": "demo.personal@brakmann.example",
    "vertrieb": "demo.vertrieb@brakmann.example",
    "kessling": "demo.admin@kessling-logistik.example",
}


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class DemoIn(BaseModel):
    role: Literal["admin", "redaktion", "support", "personal", "vertrieb", "kessling"]


class MeUser(BaseModel):
    id: uuid.UUID
    email: str
    first_name: str
    last_name: str
    role: str
    department: str
    job_title: str
    is_demo: bool
    locale: str


class MeTenant(BaseModel):
    id: uuid.UUID
    name: str


class GroupRef(BaseModel):
    id: uuid.UUID
    name: str


class MeOut(BaseModel):
    user: MeUser
    tenant: MeTenant
    groups: list[GroupRef]
    capabilities: list[str]
    demo_mode: bool
    llm_mode: str


class PasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=12, max_length=200)


class ProfileIn(BaseModel):
    locale: Literal["de", "en"]


def me_payload(db: Session, user: User) -> MeOut:
    groups = db.scalars(
        select(Group).join(GroupMember, GroupMember.group_id == Group.id).where(GroupMember.user_id == user.id).order_by(Group.name)
    ).all()
    s = get_settings()
    return MeOut(
        user=MeUser.model_validate(user, from_attributes=True),
        tenant=MeTenant(id=user.tenant.id, name=user.tenant.name),
        groups=[GroupRef(id=g.id, name=g.name) for g in groups],
        capabilities=CAPABILITIES.get(user.role, []),
        demo_mode=s.demo_mode,
        llm_mode=s.effective_llm_provider,
    )


def _set_cookies(response: Response, db: Session, user: User, family: uuid.UUID | None = None) -> None:
    s = get_settings()
    raw = new_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            family_id=family or uuid.uuid4(),
            token_hash=sha256(raw),
            expires_at=datetime.now(UTC) + REFRESH_TTL,
        )
    )
    response.set_cookie(
        ACCESS_COOKIE,
        create_access_token(user.id, user.tenant_id, user.role),
        max_age=int(ACCESS_TTL.total_seconds()),
        httponly=True,
        secure=s.cookie_secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        REFRESH_COOKIE,
        raw,
        max_age=int(REFRESH_TTL.total_seconds()),
        httponly=True,
        secure=s.cookie_secure,
        samesite="lax",
        path="/api/v1/auth",
    )


def _login(request: Request, response: Response, db: Session, user: User, method: str) -> MeOut:
    user.last_login_at = now()
    _set_cookies(response, db, user)
    audit(
        db,
        "auth.login",
        principal=Principal(user),
        target_type="user",
        target_id=user.id,
        target_label=user.email,
        details={"method": method},
        request=request,
    )
    db.commit()
    return me_payload(db, user)


@router.post("/login", response_model=MeOut)
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> MeOut:
    s = get_settings()
    email = body.email.lower()
    if not limiter.hit(f"login:{client_ip(request)}", s.login_rate_per_minute) or not limiter.hit(
        f"login:{email}", s.login_rate_per_minute
    ):
        raise AppError(429, "rate_limited", "Zu viele Anmeldeversuche. Bitte in einer Minute erneut versuchen.")
    user = db.scalar(select(User).where(User.email == email))
    if not verify_password(body.password, user.password_hash if user else None) or user is None or not user.is_active:
        raise AppError(401, "invalid_credentials", "E-Mail oder Passwort ist falsch.")
    return _login(request, response, db, user, "password")


@router.post("/demo", response_model=MeOut)
def demo_login(body: DemoIn, request: Request, response: Response, db: Session = Depends(get_db)) -> MeOut:
    """One-click sign-in for the public demo; only read-only demo accounts are reachable this way."""
    if not get_settings().demo_mode:
        raise AppError(404, "not_found", "Nicht verfügbar.")
    if not limiter.hit(f"demo:{client_ip(request)}", 30):
        raise AppError(429, "rate_limited", "Zu viele Anmeldungen. Bitte kurz warten.")
    user = db.scalar(select(User).where(User.email == DEMO_ACCOUNTS[body.role], User.is_demo.is_(True)))
    if user is None:
        raise AppError(404, "not_found", "Demo-Konto nicht gefunden.")
    return _login(request, response, db, user, "demo")


@router.post("/refresh", response_model=Ok)
def refresh(request: Request, response: Response, db: Session = Depends(get_db)) -> Ok:
    raw = request.cookies.get(REFRESH_COOKIE)
    if not raw:
        raise AppError(401, "unauthenticated", "Bitte melden Sie sich an.")
    tok = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == sha256(raw)).with_for_update())
    if tok is None or tok.revoked_at is not None or tok.expires_at < datetime.now(UTC):
        raise AppError(401, "unauthenticated", "Sitzung abgelaufen. Bitte erneut anmelden.")
    # replay of a rotated token: revoke the whole family (stolen-token defence); small grace for parallel tabs
    if tok.used_at is not None and datetime.now(UTC) - tok.used_at > timedelta(seconds=10):
        db.execute(update(RefreshToken).where(RefreshToken.family_id == tok.family_id).values(revoked_at=now()))
        db.commit()
        raise AppError(401, "token_reused", "Sitzung ungültig. Bitte erneut anmelden.")
    user = db.get(User, tok.user_id)
    if user is None or not user.is_active:
        raise AppError(401, "unauthenticated", "Bitte melden Sie sich an.")
    tok.used_at = tok.used_at or now()
    _set_cookies(response, db, user, tok.family_id)
    db.commit()
    return Ok()


@router.post("/logout", response_model=Ok)
def logout(request: Request, response: Response, db: Session = Depends(get_db)) -> Ok:
    raw = request.cookies.get(REFRESH_COOKIE)
    if raw:
        tok = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == sha256(raw)))
        if tok:
            db.execute(update(RefreshToken).where(RefreshToken.family_id == tok.family_id).values(revoked_at=now()))
            db.commit()
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")
    return Ok()


@router.get("/me", response_model=MeOut)
def me(p: Principal = Depends(ANY_USER), db: Session = Depends(get_db)) -> MeOut:
    return me_payload(db, p.user)


@router.patch("/me", response_model=MeOut)
def update_me(body: ProfileIn, p: Principal = Depends(ANY_USER), db: Session = Depends(get_db)) -> MeOut:
    p.user.locale = body.locale
    db.commit()
    return me_payload(db, p.user)


@router.post("/me/password", response_model=Ok)
def change_password(body: PasswordIn, request: Request, p: Principal = Depends(ANY_USER), db: Session = Depends(get_db)) -> Ok:
    if not verify_password(body.current_password, p.user.password_hash):
        raise AppError(
            422,
            "invalid_password",
            "Das aktuelle Passwort ist falsch.",
            [{"location": "current_password", "message": "Passwort ist falsch."}],
        )
    p.user.password_hash = hash_password(body.new_password)
    db.execute(update(RefreshToken).where(RefreshToken.user_id == p.id).values(revoked_at=now()))
    audit(db, "auth.password_changed", principal=p, target_type="user", target_id=p.id, request=request)
    db.commit()
    return Ok()


class DemoAccount(BaseModel):
    key: str
    email: str


@router.get("/demo-accounts", response_model=list[DemoAccount])
def demo_accounts() -> list[DemoAccount]:
    if not get_settings().demo_mode:
        return []
    return [DemoAccount(key=k, email=v) for k, v in DEMO_ACCOUNTS.items()]
