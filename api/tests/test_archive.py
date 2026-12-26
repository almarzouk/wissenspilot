"""The archive picture on the start pages follows the same read rules as the answers."""

from datetime import date

from tests.conftest import ask


def _archive(c, days: int = 30) -> dict:  # type: ignore[no-untyped-def,type-arg]
    r = c.get("/api/v1/dashboard/archive", params={"days": days})
    assert r.status_code == 200, r.text
    return r.json()


def test_editors_see_the_whole_archive_and_everybody_else_only_readable_documents(login) -> None:  # type: ignore[no-untyped-def]
    everything, sales, hr = _archive(login("redaktion")), _archive(login("vertrieb")), _archive(login("personal"))
    names = {c["name"] for c in everything["collections"]}
    assert {"Personal (vertraulich)", "Einkauf"} <= names
    assert "Personal (vertraulich)" not in {c["name"] for c in sales["collections"]}
    assert "Personal (vertraulich)" in {c["name"] for c in hr["collections"]}
    assert not any("Sabbatical" in d["title"] for d in sales["documents"])
    # a document with its own restriction stays hidden although its collection is readable
    assert any("Vertriebsziele 2027" in d["title"] and d["group_ids"] for d in everything["documents"])
    assert not any("Vertriebsziele 2027" in d["title"] for d in sales["documents"])
    assert {g["name"] for g in sales["groups"]} == {"Alle Mitarbeitenden", "Vertrieb"}
    assert next(g for g in everything["groups"] if g["name"] == "Alle Mitarbeitenden")["everyone"] is True


def test_question_figures_are_for_the_administration_only(login) -> None:  # type: ignore[no-untyped-def]
    admin = _archive(login("admin"))
    assert len(admin["days"]) == len(admin["questions"]) == len(admin["answered"]) == 30
    assert admin["days"][-1] >= admin["days"][0] and date.fromisoformat(admin["days"][0])
    assert sum(sum(v) for v in admin["channels"].values()) == sum(admin["questions"]) == sum(h["questions"] for h in admin["hours"])
    for role in ("redaktion", "support", "personal"):
        other = _archive(login(role))
        assert other["questions"] is None and other["answered"] is None and other["channels"] is None and other["hours"] is None
        assert login(role).get("/api/v1/analytics/questions").status_code == 403


def test_an_answer_counts_for_its_source(login) -> None:  # type: ignore[no-untyped-def]
    hr, admin = login("personal"), login("admin")

    def sabbatical() -> dict:  # type: ignore[type-arg]
        return next(d for d in _archive(hr)["documents"] if d["title"] == "Sabbatical-Programm")

    before, mine = sabbatical(), _archive(hr)["my_questions"][-1]
    ask(hr, "Wie beantrage ich ein Sabbatical?")
    after = sabbatical()
    assert after["hits"] == before["hits"] + 1 and after["last_hit"]
    assert _archive(hr)["my_questions"][-1] == mine + 1
    rows = admin.get("/api/v1/analytics/questions", params={"document_id": after["id"]}).json()
    assert rows[0]["question"] == "Wie beantrage ich ein Sabbatical?" and rows[0]["answered"] is True
    assert set(rows[0]) == {"question", "answered", "channel", "asked_at"}
    today = _archive(admin)["days"][-1]
    assert any("Sabbatical" in r["question"] for r in admin.get("/api/v1/analytics/questions", params={"day": today}).json())


def test_archive_is_separate_per_tenant(login, anon) -> None:  # type: ignore[no-untyped-def]
    kessling = _archive(login("kessling", demo=True))
    assert sum(kessling["questions"]) == 0
    assert not any("Sabbatical" in d["title"] for d in kessling["documents"])
    brakmann = next(d["id"] for d in _archive(login("admin"))["documents"] if d["hits"])
    assert login("kessling", demo=True).get("/api/v1/analytics/questions", params={"document_id": brakmann}).json() == []
    assert anon.get("/api/v1/dashboard/archive").status_code == 401


def test_analytics_and_archive_cut_the_same_days(login) -> None:  # type: ignore[no-untyped-def]
    admin = login("admin")
    for days in (7, 30):
        archive, overview = _archive(admin, days), admin.get("/api/v1/analytics/overview", params={"days": days}).json()
        assert [d["day"] for d in overview["daily"]] == archive["days"]  # days without questions included
        assert [d["questions"] for d in overview["daily"]] == archive["questions"]
        assert overview["questions"] == sum(archive["questions"])
        assert overview["unanswered"] == sum(archive["questions"]) - sum(archive["answered"])
