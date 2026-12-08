"""Test setup: a separate database, migrated and seeded once per session with the real demo data.

Set TEST_DATABASE_URL (it must differ from DATABASE_URL); the test database is wiped by the seeder.
"""

import os

import pytest

_test_url = os.environ.get("TEST_DATABASE_URL")
if not _test_url:
    from dotenv import dotenv_values

    _test_url = dotenv_values(".env").get("TEST_DATABASE_URL")
if not _test_url:
    raise RuntimeError("TEST_DATABASE_URL is not set")

os.environ.update(
    {
        "APP_ENV": "test",
        "DATABASE_URL": _test_url,
        "DEMO_MODE": "true",
        "SEED_PASSWORD": "Test-Private-Passwort-1",
        "INGEST_INLINE": "true",
        "LLM_PROVIDER": "stub",
        "OPENAI_API_KEY": "",
        "LOGIN_RATE_PER_MINUTE": "1000",
        "STORAGE_DIR": "var/test-storage",
        "PUBLIC_ORIGIN": "http://testserver",
    }
)
os.environ.setdefault("JWT_SECRET", "test-secret-" + "x" * 40)

from fastapi.testclient import TestClient  # noqa: E402

PRIVATE_PW = os.environ["SEED_PASSWORD"]


@pytest.fixture(scope="session", autouse=True)
def seeded() -> None:
    from alembic import command
    from alembic.config import Config

    command.upgrade(Config("alembic.ini"), "head")
    from app.core.db import _factory
    from app.seed.seeder import seed

    db = _factory()()
    try:
        seed(db)
    finally:
        db.close()


@pytest.fixture(scope="session")
def app():  # type: ignore[no-untyped-def]
    from app.main import create_app

    return create_app()


def _client(app) -> TestClient:  # type: ignore[no-untyped-def]
    return TestClient(app, headers={"Origin": "http://testserver"})


@pytest.fixture
def anon(app) -> TestClient:  # type: ignore[no-untyped-def]
    return _client(app)


@pytest.fixture
def login(app):  # type: ignore[no-untyped-def]
    """login("personal") → private writable account; login("personal", demo=True) → read-only demo account."""

    def _login(key: str, demo: bool = False) -> TestClient:
        c = _client(app)
        if demo:
            r = c.post("/api/v1/auth/demo", json={"role": key})
        else:
            r = c.post("/api/v1/auth/login", json={"email": f"{key}@brakmann.example", "password": PRIVATE_PW})
        assert r.status_code == 200, r.text
        return c

    return _login


def ask(c: TestClient, question: str) -> str:
    """Ask via the chat SSE endpoint and return the raw event stream."""
    conv = c.post("/api/v1/conversations", json={}).json()
    r = c.post(f"/api/v1/conversations/{conv['id']}/messages", json={"question": question})
    assert r.status_code == 200, r.text
    return r.text
