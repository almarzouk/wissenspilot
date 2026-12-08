from fastapi.testclient import TestClient

from tests.conftest import PRIVATE_PW


def test_login_and_me(login) -> None:  # type: ignore[no-untyped-def]
    c = login("admin")
    me = c.get("/api/v1/auth/me").json()
    assert me["user"]["role"] == "admin" and not me["user"]["is_demo"]
    assert "users" in me["capabilities"]


def test_wrong_password_is_rejected(anon: TestClient) -> None:
    r = anon.post("/api/v1/auth/login", json={"email": "admin@brakmann.example", "password": "falsch"})
    assert r.status_code == 401
    assert r.headers["content-type"].startswith("application/problem+json")


def test_unauthenticated_requests_get_401(anon: TestClient) -> None:
    assert anon.get("/api/v1/documents").status_code == 401
    assert anon.get("/api/v1/auth/me").status_code == 401


def test_cross_origin_post_is_blocked(app) -> None:  # type: ignore[no-untyped-def]
    c = TestClient(app, headers={"Origin": "https://evil.example"})
    r = c.post("/api/v1/auth/login", json={"email": "admin@brakmann.example", "password": PRIVATE_PW})
    assert r.status_code == 403


def test_refresh_rotates_and_detects_reuse(login) -> None:  # type: ignore[no-untyped-def]
    c = login("support")
    old = c.cookies.get("wp_refresh")
    assert c.post("/api/v1/auth/refresh").status_code == 200
    assert c.cookies.get("wp_refresh") != old
    # replaying the old refresh token (after the 10 s grace for parallel tabs) revokes the whole family
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import update

    from app.core.db import session_scope
    from app.core.security import sha256
    from app.models import RefreshToken

    with session_scope() as db:
        db.execute(
            update(RefreshToken).where(RefreshToken.token_hash == sha256(old)).values(used_at=datetime.now(UTC) - timedelta(minutes=1))
        )
    c2 = TestClient(c.app, headers={"Origin": "http://testserver"})
    c2.cookies.set("wp_refresh", old, path="/api/v1/auth")
    assert c2.post("/api/v1/auth/refresh").status_code == 401
    assert c.post("/api/v1/auth/refresh").status_code == 401


def test_roles_are_enforced_in_backend(login) -> None:  # type: ignore[no-untyped-def]
    staff = login("vertrieb")
    assert staff.get("/api/v1/users").status_code == 403
    assert staff.get("/api/v1/collections").status_code in (200, 403)
    assert staff.get("/api/v1/audit").status_code == 403
    assert staff.post("/api/v1/collections", json={"name": "X"}).status_code == 403
    support = login("support")
    assert support.get("/api/v1/inbox").status_code == 200
    assert support.get("/api/v1/eval-runs").status_code == 403


def test_demo_accounts_are_read_only(login) -> None:  # type: ignore[no-untyped-def]
    c = login("admin", demo=True)
    assert c.get("/api/v1/users").status_code == 200
    r = c.post("/api/v1/groups", json={"name": "Neue Gruppe"})
    assert r.status_code == 403 and r.json()["code"] == "demo_read_only"
    assert c.patch("/api/v1/tenant", json={"name": "Umbenannt"}).status_code == 403
    # chatting stays allowed for demo users
    conv = c.post("/api/v1/conversations", json={})
    assert conv.status_code == 201
