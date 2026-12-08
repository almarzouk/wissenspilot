from fastapi.testclient import TestClient

from tests.conftest import ask


def test_exhausted_tenant_budget_blocks_questions(login) -> None:  # type: ignore[no-untyped-def]
    # Kessling's seeded monthly budget (1 €) is already used up
    stream = ask(login("kessling", demo=True), "Wie melde ich eine Lieferverzögerung?")
    assert "budget_exhausted" in stream


def test_usage_is_recorded_and_visible_to_admin(login) -> None:  # type: ignore[no-untyped-def]
    summary = login("admin").get("/api/v1/usage/summary").json()
    assert summary["questions"] > 0
    assert login("support").get("/api/v1/usage/summary").status_code == 403


def test_widget_answers_only_from_public_collection(anon: TestClient) -> None:
    cfg = anon.get("/api/v1/public/widget/wk_demo_brakmann")
    assert cfg.status_code == 200
    sess = anon.post("/api/v1/public/widget/wk_demo_brakmann/sessions", json={})
    assert sess.status_code == 201, sess.text
    token = sess.json()["session_token"]
    h = {"X-Widget-Session": token}
    r = anon.post("/api/v1/public/widget/wk_demo_brakmann/messages", json={"question": "Wie lange gilt die Garantie?"}, headers=h)
    assert r.status_code == 200, r.text
    assert "Garantie" in r.text
    r = anon.post("/api/v1/public/widget/wk_demo_brakmann/messages", json={"question": "Wie beantrage ich ein Sabbatical?"}, headers=h)
    assert "Zeitwertkonto" not in r.text


def test_unknown_widget_key_is_404(anon: TestClient) -> None:
    assert anon.get("/api/v1/public/widget/wk_gibt_es_nicht").status_code == 404


def test_api_key_scoped_to_ask(login, app) -> None:  # type: ignore[no-untyped-def]
    admin = login("admin")
    created = admin.post("/api/v1/api-keys", json={"name": "Test"})
    assert created.status_code == 201, created.text
    secret = created.json()["secret"]
    c = TestClient(app, headers={"Authorization": f"Bearer {secret}"})
    r = c.post("/api/v1/ask", json={"question": "Wie lange gilt die Garantie?"})
    assert r.status_code == 200 and r.json()["answered"]
    assert c.get("/api/v1/users").status_code in (401, 403)
