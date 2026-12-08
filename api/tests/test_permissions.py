"""The core promise: answers only come from documents the asking user may read."""

import io

from tests.conftest import ask


def _search_titles(c, q: str) -> set[str]:  # type: ignore[no-untyped-def]
    r = c.get("/api/v1/search", params={"q": q})
    assert r.status_code == 200
    return {h["title"] for h in r.json()}


def test_confidential_collection_is_filtered_in_retrieval(login) -> None:  # type: ignore[no-untyped-def]
    personal, sales = login("personal"), login("vertrieb")
    assert any("Sabbatical" in t for t in _search_titles(personal, "Sabbatical Zeitwertkonto"))
    assert not any("Sabbatical" in t for t in _search_titles(sales, "Sabbatical Zeitwertkonto"))


def test_answer_is_cited_for_allowed_user_and_refused_otherwise(login) -> None:  # type: ignore[no-untyped-def]
    allowed = ask(login("personal"), "Wie beantrage ich ein Sabbatical?")
    assert "event: sources" in allowed and "Sabbatical" in allowed and "[1]" in allowed
    denied = ask(login("vertrieb"), "Wie beantrage ich ein Sabbatical?")
    assert "keine Antwort" in denied and "Zeitwertkonto" not in denied


def test_tenants_are_isolated(login, app) -> None:  # type: ignore[no-untyped-def]
    kessling = login("kessling", demo=True)
    assert not _search_titles(kessling, "Garantie Neumaschinen")
    brakmann_doc = login("admin").get("/api/v1/documents", params={"size": 1}).json()["items"][0]["id"]
    assert kessling.get(f"/api/v1/documents/{brakmann_doc}").status_code == 404
    assert kessling.get(f"/api/v1/documents/{brakmann_doc}/file").status_code == 404


def test_document_permission_takes_effect_immediately(login) -> None:  # type: ignore[no-untyped-def]
    editor, sales = login("redaktion"), login("vertrieb")
    cols = {c["name"]: c for c in editor.get("/api/v1/collections").json()}
    handbook = cols["Mitarbeiterhandbuch"]
    body = b"## Parkplatzordnung\nDie Parkplaetze im Innenhof sind fuer Gaeste reserviert. Mitarbeitende parken auf dem Parkplatz Nord an der Quellenstrasse."
    r = editor.post(
        "/api/v1/documents",
        data={"collection_id": handbook["id"], "title": "Parkplatzordnung Werk Lindenfeld"},
        files={"file": ("parkplatz.md", io.BytesIO(body), "text/markdown")},
    )
    assert r.status_code == 201, r.text
    did = r.json()["id"]
    assert editor.get(f"/api/v1/documents/{did}/status").json()["status"] == "ready"
    assert "Parkplatzordnung Werk Lindenfeld" in _search_titles(sales, "Parkplatz Nord Mitarbeitende parken")

    groups = {g["name"]: g["id"] for g in login("admin").get("/api/v1/groups").json()}
    assert editor.put(f"/api/v1/documents/{did}/permissions", json={"group_ids": [groups["Geschäftsführung"]]}).status_code == 200
    assert "Parkplatzordnung Werk Lindenfeld" not in _search_titles(sales, "Parkplatz Nord Mitarbeitende parken")
    assert sales.get(f"/api/v1/documents/{did}/file").status_code in (403, 404)


def test_citation_preview_is_owner_only(login) -> None:  # type: ignore[no-untyped-def]
    personal = login("personal")
    conv = personal.post("/api/v1/conversations", json={}).json()
    personal.post(f"/api/v1/conversations/{conv['id']}/messages", json={"question": "Wie beantrage ich ein Sabbatical?"})
    detail = personal.get(f"/api/v1/conversations/{conv['id']}").json()
    citations = [c for m in detail["messages"] for c in m["citations"]]
    assert citations
    cid = citations[0]["id"]
    preview = personal.get(f"/api/v1/citations/{cid}/preview")
    assert preview.status_code == 200
    assert login("vertrieb").get(f"/api/v1/citations/{cid}/preview").status_code == 404
    assert login("vertrieb").get(f"/api/v1/conversations/{conv['id']}").status_code == 404
