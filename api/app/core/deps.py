"""Request dependencies: authentication, role checks and the demo read-only guard."""

import ipaddress
import re
import uuid
from collections.abc import Callable
from dataclasses import dataclass

from fastapi import Depends, Request
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import ApiKey, User, now

from .config import get_settings
from .db import get_db
from .errors import AppError
from .security import ACCESS_COOKIE, decode_access_token, sha256

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

# Demo accounts may use the assistant (that is the point of the demo) but change nothing else.
DEMO_ALLOWED = [
    re.compile(r"^/api/v1/conversations$"),
    re.compile(r"^/api/v1/conversations/[0-9a-f-]+/messages$"),
    re.compile(r"^/api/v1/messages/[0-9a-f-]+/feedback$"),
    re.compile(r"^/api/v1/auth/logout$"),
]


@dataclass
class Principal:
    user: User
    via_api_key: bool = False

    @property
    def id(self) -> uuid.UUID:
        return self.user.id

    @property
    def tenant_id(self) -> uuid.UUID:
        return self.user.tenant_id

    @property
    def role(self) -> str:
        return self.user.role


def client_ip(request: Request) -> str:
    if get_settings().trust_proxy_headers:
        fwd = request.headers.get("x-forwarded-for")
        if fwd:
            return fwd.split(",")[0].strip()
    return request.client.host if request.client else ""


def mask_ip(ip: str) -> str:
    """Store only a shortened IP (DSGVO): IPv4 /24, IPv6 /48."""
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return ""
    prefix = 24 if addr.version == 4 else 48
    return str(ipaddress.ip_network(f"{ip}/{prefix}", strict=False).network_address)


def _demo_guard(request: Request, user: User) -> None:
    if not user.is_demo or request.method in SAFE_METHODS:
        return
    if any(p.match(request.url.path) for p in DEMO_ALLOWED):
        return
    raise AppError(
        403,
        "demo_read_only",
        "Dieses Demo-Konto ist schreibgeschützt. Fragen stellen und bewerten ist möglich, Änderungen nicht.",
    )


def current_principal(request: Request, db: Session = Depends(get_db)) -> Principal:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer wp_"):
        key = db.scalar(select(ApiKey).where(ApiKey.key_hash == sha256(auth[7:].strip()), ApiKey.revoked_at.is_(None)))
        if key is None:
            raise AppError(401, "invalid_api_key", "API-Schlüssel ist ungültig oder widerrufen.")
        user = db.get(User, key.owner_id)
        if user is None or not user.is_active:
            raise AppError(401, "invalid_api_key", "API-Schlüssel ist ungültig oder widerrufen.")
        db.execute(update(ApiKey).where(ApiKey.id == key.id).values(last_used_at=now(), request_count=ApiKey.request_count + 1))
        db.commit()
        if not request.url.path.startswith("/api/v1/ask"):
            raise AppError(403, "api_key_scope", "API-Schlüssel gelten nur für /api/v1/ask.")
        _demo_guard(request, user)
        return Principal(user=user, via_api_key=True)

    token = request.cookies.get(ACCESS_COOKIE)
    claims = decode_access_token(token) if token else None
    if not claims:
        raise AppError(401, "unauthenticated", "Bitte melden Sie sich an.")
    user = db.get(User, uuid.UUID(claims["sub"]))
    if user is None or not user.is_active:
        raise AppError(401, "unauthenticated", "Bitte melden Sie sich an.")
    _demo_guard(request, user)
    return Principal(user=user)


def require_roles(*roles: str) -> Callable[..., Principal]:
    def dep(p: Principal = Depends(current_principal)) -> Principal:
        if p.role not in roles:
            raise AppError(403, "forbidden", "Für diesen Bereich fehlt die Berechtigung.")
        return p

    return dep


ADMIN = require_roles("admin")
EDITOR = require_roles("admin", "redakteur")
SUPPORT = require_roles("admin", "support")
ANY_USER = current_principal
