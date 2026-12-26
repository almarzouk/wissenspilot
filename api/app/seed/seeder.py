"""Deterministic demo data: two tenants, 130+ users, 121 documents (pre-indexed), usage history,
widget conversations, golden set with real evaluation runs. Wipes everything except roles."""

import random
import shutil
import time
import unicodedata
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from faker import Faker
from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password, sha256
from app.models import (
    AuditEvent,
    Budget,
    CannedReply,
    Collection,
    CollectionPermission,
    ConfigVersion,
    Connector,
    Conversation,
    Document,
    DocumentPermission,
    EvalQuestion,
    EvalRun,
    EvalSet,
    Feedback,
    Group,
    GroupMember,
    Handover,
    IngestionJob,
    KnowledgeArticle,
    Message,
    ModelRoute,
    RetentionPolicy,
    RetrievalLog,
    Source,
    Tenant,
    UsageRecord,
    User,
    Widget,
    WidgetMessage,
    WidgetSession,
)
from app.services import evaluation, ingest
from app.services.answer import AnswerResult, run_answer
from app.services.connectors import run_sync
from app.services.days import BERLIN
from app.services.embedding import score_floor

from . import content as C
from .render import render

DEMO_WIDGET_KEY = "wk_demo_brakmann"
SEED = 20261208

KEEP = {"roles", "alembic_version", "app_state"}


def _office_time(rnd: random.Random, days: int, first: int = 1) -> datetime:
    """A moment during office hours (7 to 17 h Berlin) on one of the last working days."""
    day = datetime.now(BERLIN).date() - timedelta(days=rnd.randint(first, days))
    while day.weekday() >= 5:
        day -= timedelta(days=1)
    hour = rnd.choice([7, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 12, 13, 13, 14, 14, 15, 15, 16, 17])
    return datetime(day.year, day.month, day.day, hour, rnd.randint(0, 59), rnd.randint(0, 59), tzinfo=BERLIN)


def _ascii(s: str) -> str:
    s = (
        s.replace("ä", "ae")
        .replace("ö", "oe")
        .replace("ü", "ue")
        .replace("ß", "ss")
        .replace("Ä", "Ae")
        .replace("Ö", "Oe")
        .replace("Ü", "Ue")
    )
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower().replace(" ", "")


def wipe(db: Session) -> None:
    tables = [r[0] for r in db.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='public'")).all() if r[0] not in KEEP]
    db.execute(text("TRUNCATE " + ", ".join(f'"{t}"' for t in tables) + " CASCADE"))
    db.commit()
    root = Path(get_settings().storage_dir).resolve()
    if root.exists():
        for child in root.iterdir():
            if child.is_dir():
                shutil.rmtree(child)


def seed(db: Session, verbose: bool = False) -> None:
    t0 = time.monotonic()
    log = print if verbose else (lambda *a, **k: None)
    s = get_settings()
    rnd = random.Random(SEED)
    fake = Faker("de_DE")
    fake.seed_instance(SEED)
    wipe(db)
    private_pw = hash_password(s.seed_password or uuid.uuid4().hex)
    demo_pw = hash_password(s.demo_password)
    staff_pw = hash_password(uuid.uuid4().hex)  # synthetic staff cannot sign in

    # ------------------------------------------------------------------ tenant 1
    t1 = Tenant(name=C.COMPANY, slug="brakmann", industry="Maschinenbau (fiktiv)", city="Lindenfeld")
    db.add(t1)
    db.flush()
    groups = {name: Group(tenant_id=t1.id, name=name, description=desc) for name, desc in C.GROUPS}
    db.add_all(groups.values())
    db.flush()

    users: list[User] = []
    named = [
        # key, first, last, dept, title, role, groups
        (
            "admin",
            "Sabine",
            "Hollmann",
            "IT",
            "Leitung IT und Wissensmanagement",
            "admin",
            ["Alle Mitarbeitenden", "Geschäftsführung", "Technik & Service", "Vertrieb", "Personal (HR)", "Einkauf"],
        ),
        (
            "redaktion",
            "Jonas",
            "Peters",
            "Qualitätsmanagement",
            "Redakteur Wissensbasis",
            "redakteur",
            ["Alle Mitarbeitenden", "Technik & Service"],
        ),
        ("support", "Leonie", "Arslan", "Kundenservice", "Kundenservice", "support", ["Alle Mitarbeitenden"]),
        ("personal", "Miriam", "Kaya", "Personal", "Personalreferentin", "mitarbeiter", ["Alle Mitarbeitenden", "Personal (HR)"]),
        ("vertrieb", "Tobias", "Wendt", "Vertrieb", "Vertriebsingenieur", "mitarbeiter", ["Alle Mitarbeitenden", "Vertrieb"]),
    ]
    named_users: dict[str, User] = {}
    for demo in (True, False):
        for key, first, last, dept, title, role, gs in named:
            email = f"{'demo.' if demo else ''}{key}@brakmann.example"
            u = User(
                tenant_id=t1.id,
                email=email,
                first_name=first,
                last_name=last,
                department=dept,
                job_title=title,
                role=role,
                password_hash=demo_pw if demo else private_pw,
                is_demo=demo,
                created_at=datetime.now(UTC) - timedelta(days=200),
            )
            db.add(u)
            db.flush()
            for g in gs:
                db.add(GroupMember(group_id=groups[g].id, user_id=u.id))
            named_users[("demo." if demo else "") + key] = u
            users.append(u)

    departments = [
        (
            "Fertigung",
            26,
            ["Technik & Service"],
            "mitarbeiter",
            ["Zerspanungsmechaniker", "Industriemechanikerin", "Schichtleiter", "Maschinenbediener"],
        ),
        ("Service", 18, ["Technik & Service"], "mitarbeiter", ["Servicetechniker", "Servicetechnikerin", "Serviceleitung"]),
        ("Konstruktion", 14, ["Technik & Service"], "mitarbeiter", ["Konstrukteur", "Konstrukteurin", "Elektrokonstrukteur"]),
        ("Vertrieb", 16, ["Vertrieb"], "mitarbeiter", ["Vertriebsingenieur", "Innendienst", "Gebietsverkaufsleiterin"]),
        ("Personal", 6, ["Personal (HR)"], "mitarbeiter", ["Personalreferent", "Lohnbuchhaltung", "Ausbildungsleitung"]),
        ("Einkauf", 8, ["Einkauf"], "mitarbeiter", ["Einkäufer", "Strategische Einkäuferin", "Disponent"]),
        ("Finanzen", 6, [], "mitarbeiter", ["Controllerin", "Buchhalter"]),
        ("IT", 5, [], "mitarbeiter", ["Systemadministrator", "Anwendungsbetreuerin"]),
        ("Kundenservice", 4, [], "support", ["Kundenservice"]),
        ("Qualitätsmanagement", 3, ["Technik & Service"], "redakteur", ["Qualitätsmanagerin", "Technischer Redakteur"]),
        (
            "Geschäftsführung",
            3,
            ["Geschäftsführung", "Vertrieb", "Personal (HR)", "Einkauf"],
            "mitarbeiter",
            ["Geschäftsführer", "Bereichsleiterin"],
        ),
    ]
    seen_emails = {u.email for u in users}
    for dept, n, gs, role, titles in departments:
        for _ in range(n):
            first, last = fake.first_name(), fake.last_name()
            email = f"{_ascii(first)}.{_ascii(last)}@brakmann.example"
            while email in seen_emails:
                email = email.replace("@", f"{rnd.randint(2, 9)}@")
            seen_emails.add(email)
            u = User(
                tenant_id=t1.id,
                email=email,
                first_name=first,
                last_name=last,
                department=dept,
                job_title=rnd.choice(titles),
                role=role,
                password_hash=staff_pw,
                is_active=rnd.random() > 0.03,
                created_at=datetime.now(UTC) - timedelta(days=rnd.randint(30, 900)),
                last_login_at=datetime.now(UTC) - timedelta(days=rnd.randint(0, 40), hours=rnd.randint(0, 20)),
            )
            db.add(u)
            db.flush()
            for g in ["Alle Mitarbeitenden", *gs]:
                db.add(GroupMember(group_id=groups[g].id, user_id=u.id))
            users.append(u)
    log(f"users: {len(users)}")

    cols: dict[str, Collection] = {}
    for name, desc, vis, gs, color in C.COLLECTIONS:
        c = Collection(tenant_id=t1.id, name=name, description=desc, visibility=vis, color=color, pii_redaction=name != "Öffentliche FAQ")
        db.add(c)
        db.flush()
        for g in gs:
            db.add(CollectionPermission(collection_id=c.id, group_id=groups[g].id))
        cols[name] = c
    cfg = ConfigVersion(
        tenant_id=t1.id,
        version=1,
        status="active",
        min_score=score_floor(),
        note="Ausgangskonfiguration",
        activated_at=datetime.now(UTC) - timedelta(days=90),
        created_at=datetime.now(UTC) - timedelta(days=90),
    )
    db.add(cfg)
    db.flush()

    upload = Source(tenant_id=t1.id, kind="upload", name="Manueller Upload")
    db.add(upload)
    db.flush()
    editor = named_users["redaktion"]
    docs: dict[str, Document] = {}
    for i, d in enumerate(C.D):
        fname, data = render(d)
        doc = ingest.add_document(
            db,
            tenant_id=t1.id,
            collection=cols[d.collection],
            filename=fname,
            data=data,
            title=d.title,
            user_id=editor.id,
            source_id=upload.id,
            enqueue=False,
        )
        doc.created_at = datetime.now(UTC) - timedelta(days=120 - i % 100, hours=rnd.randint(0, 9))
        for g in d.restricted_to:
            db.add(DocumentPermission(document_id=doc.id, group_id=groups[g].id))
        ingest.index_document(db, doc)
        docs[d.key] = doc
    db.commit()
    log(f"documents indexed: {len(docs)} ({time.monotonic() - t0:.0f}s)")

    sp_source = Source(tenant_id=t1.id, kind="sharepoint", name="SharePoint Intranet Technik")
    db.add(sp_source)
    db.flush()
    conn = Connector(
        tenant_id=t1.id,
        source_id=sp_source.id,
        kind="sharepoint",
        name="SharePoint Intranet Technik",
        collection_id=cols["Intranet Technik"].id,
        config={"site": "intranet/technik", "simulated": True},
    )
    db.add(conn)
    db.flush()
    run_sync(db, conn, editor.id)
    for job in db.scalars(select(IngestionJob).where(IngestionJob.status == "queued")).all():
        d2 = db.get(Document, job.document_id)
        if d2:
            ingest.index_document(db, d2)
        job.status = "done"
    db.commit()

    # ------------------------------------------------------------------ support & widget
    w = Widget(
        tenant_id=t1.id,
        name="Website-Assistent",
        public_key=DEMO_WIDGET_KEY,
        greeting="Guten Tag! Ich beantworte Fragen zu Lieferzeiten, Garantie, Ersatzteilen und Service.",
        accent_color="#0f766e",
        allowed_origins=[],
        rate_per_minute=8,
        daily_message_cap=400,
    )
    db.add(w)
    for title, body, sc in [
        ("Begrüßung", "Guten Tag, hier ist der Kundenservice von Brakmann. Wie kann ich Ihnen helfen?", "hallo"),
        (
            "Rückruf anbieten",
            "Gern ruft Sie unser Service zurück. Unter welcher Telefonnummer und wann erreichen wir Sie am besten?",
            "rueckruf",
        ),
        (
            "Ersatzteilportal",
            "Ersatzteile bestellen Sie am schnellsten im Kundenportal. Bitte halten Sie die Maschinennummer vom Typenschild bereit.",
            "ersatzteil",
        ),
        (
            "Servicetechniker",
            "Ich habe Ihren Fall an die Serviceplanung weitergegeben. Ein Techniker meldet sich innerhalb von 24 Stunden.",
            "techniker",
        ),
        ("Abschluss", "Vielen Dank für Ihre Anfrage. Ich schließe den Chat jetzt. Einen schönen Tag!", "ende"),
        (
            "Angebot anfragen",
            "Für ein individuelles Angebot leite ich Ihre Anfrage an unseren Vertrieb weiter. Welche Maschine interessiert Sie?",
            "angebot",
        ),
    ]:
        db.add(CannedReply(tenant_id=t1.id, title=title, body=body, shortcut=sc))
    db.flush()
    support_user = named_users["support"]
    widget_threads = [
        ("open", "Liefern Sie auch nach Österreich?", None, []),
        ("open", "Kann ich eine BM-400 mieten statt kaufen?", None, []),
        (
            "claimed",
            "Unsere BM-600 zeigt seit heute Fehler E-230, was tun?",
            support_user,
            [
                "Danke für Ihre Nachricht. Bitte betreiben Sie die Spindel nicht weiter. Ich habe einen Techniker für morgen früh eingeplant."
            ],
        ),
        (
            "closed",
            "Gibt es Schulungen am Wochenende?",
            support_user,
            ["Schulungen finden regulär werktags statt. Für Gruppen ab vier Personen bieten wir nach Absprache auch Samstagstermine an."],
        ),
        (
            "closed",
            "Wie lange dauert ein Austausch der Spindel?",
            support_user,
            ["Ein Spindeltausch dauert bei der BM-Reihe in der Regel einen Arbeitstag, inklusive Einmessen."],
        ),
    ]
    for i, (status, q, agent, replies) in enumerate(widget_threads):
        ws = WidgetSession(
            widget_id=w.id,
            tenant_id=t1.id,
            token_hash=sha256(uuid.uuid4().hex),
            visitor_label=f"Besucher {4100 + i * 37:X}",
            page_url="https://www.brakmann.example/service",
            created_at=datetime.now(UTC) - timedelta(hours=3 + i * 20),
        )
        db.add(ws)
        db.flush()
        base = ws.created_at
        db.add(WidgetMessage(session_id=ws.id, sender="visitor", content=q, created_at=base))
        db.add(
            WidgetMessage(
                session_id=ws.id,
                sender="bot",
                answered=False,
                created_at=base + timedelta(seconds=3),
                content="Dazu finde ich keine Antwort in den öffentlichen Unterlagen. Möchten Sie mit einer Mitarbeiterin oder einem Mitarbeiter sprechen?",
            )
        )
        db.add(
            WidgetMessage(
                session_id=ws.id,
                sender="system",
                created_at=base + timedelta(seconds=20),
                content="Ihre Anfrage wurde an unser Team weitergeleitet. Wir melden uns hier im Chat.",
            )
        )
        h = Handover(
            tenant_id=t1.id,
            session_id=ws.id,
            status=status,
            topic=q,
            created_at=base + timedelta(seconds=20),
            contact_name=f"{fake.first_name()} {fake.last_name()}" if i % 2 == 0 else "",
            contact_email="",
        )
        if agent:
            h.claimed_by, h.claimed_at = agent.id, base + timedelta(minutes=4)
            db.add(
                WidgetMessage(
                    session_id=ws.id,
                    sender="system",
                    content=f"{agent.first_name} aus dem Support-Team ist jetzt im Chat.",
                    created_at=base + timedelta(minutes=4),
                )
            )
            for k, r in enumerate(replies):
                db.add(
                    WidgetMessage(
                        session_id=ws.id, sender="agent", agent_id=agent.id, content=r, created_at=base + timedelta(minutes=6 + k)
                    )
                )
        if status == "closed":
            h.closed_at = base + timedelta(minutes=15)
        db.add(h)
    for i, (topic, answer) in enumerate(C.CLOSED_HANDOVERS):
        asked = _office_time(rnd, 29, first=2)
        taken = asked + timedelta(minutes=rnd.choice([2, 3, 4, 5, 6, 8, 9, 12, 17, 26, 41]))
        ws = WidgetSession(
            widget_id=w.id,
            tenant_id=t1.id,
            token_hash=sha256(uuid.uuid4().hex),
            visitor_label=f"Besucher {4300 + i * 23:X}",
            page_url=f"https://www.brakmann.example/{rnd.choice(['service', 'ersatzteile', 'produkte', 'kontakt'])}",
            created_at=asked,
        )
        db.add(ws)
        db.flush()
        for sender, content, at in [
            ("visitor", topic, asked),
            ("system", "Ihre Anfrage wurde an unser Team weitergeleitet. Wir melden uns hier im Chat.", asked + timedelta(seconds=20)),
            ("system", f"{support_user.first_name} aus dem Support-Team ist jetzt im Chat.", taken),
            ("agent", answer, taken + timedelta(minutes=2)),
        ]:
            db.add(
                WidgetMessage(
                    session_id=ws.id,
                    sender=sender,
                    content=content,
                    created_at=at,
                    agent_id=support_user.id if sender == "agent" else None,
                )
            )
        db.add(
            Handover(
                tenant_id=t1.id,
                session_id=ws.id,
                status="closed",
                topic=topic,
                created_at=asked + timedelta(seconds=20),
                claimed_by=support_user.id,
                claimed_at=taken,
                closed_at=taken + timedelta(minutes=rnd.randint(4, 19)),
                contact_name=f"{fake.first_name()} {fake.last_name()}" if i % 3 == 0 else "",
                contact_email="",
            )
        )
    db.flush()
    db.add(
        KnowledgeArticle(
            tenant_id=t1.id,
            title="Schulungen am Wochenende",
            status="draft",
            author_id=support_user.id,
            body="## Frage\n\nGibt es Schulungen am Wochenende?\n\n## Antwort\n\nSchulungen finden regulär werktags statt. Für Gruppen ab vier Personen bieten wir nach Absprache Samstagstermine an.",
        )
    )
    art_doc = ingest.add_document(
        db,
        tenant_id=t1.id,
        collection=cols["Öffentliche FAQ"],
        filename="artikel-lieferung-oesterreich.md",
        data="# Lieferung nach Österreich und in die Schweiz\n\n## Lieferung\n\nBrakmann liefert Maschinen und Ersatzteile auch nach Österreich und in die Schweiz. Ersatzteile kommen dort in der Regel innerhalb von zwei Werktagen an.\n".encode(),
        title="Lieferung nach Österreich und in die Schweiz",
        user_id=support_user.id,
        enqueue=False,
    )
    ingest.index_document(db, art_doc)
    db.add(
        KnowledgeArticle(
            tenant_id=t1.id,
            title="Lieferung nach Österreich und in die Schweiz",
            status="published",
            author_id=support_user.id,
            body="Brakmann liefert Maschinen und Ersatzteile auch nach Österreich und in die Schweiz.",
            collection_id=cols["Öffentliche FAQ"].id,
            document_id=art_doc.id,
            published_at=datetime.now(UTC) - timedelta(days=2),
        )
    )

    # ------------------------------------------------------------------ budgets, routes, retention
    db.add(Budget(tenant_id=t1.id, monthly_limit_cents=5000, per_user_daily_questions=60, alert_threshold=80))
    db.add(ModelRoute(tenant_id=t1.id, task="answer", model="gpt-4.1-mini"))
    db.add(ModelRoute(tenant_id=t1.id, task="widget", model="gpt-4.1-nano"))
    db.add(RetentionPolicy(tenant_id=t1.id))
    db.commit()

    # ------------------------------------------------------------------ golden set + real evaluation runs
    es = EvalSet(
        tenant_id=t1.id,
        name="Golden Set Mitarbeiterwissen",
        max_regression=0.05,
        description="32 Fragen mit erwarteter Quelle und 4 Fragen ohne Antwort, gepflegt von der Redaktion.",
    )
    db.add(es)
    db.flush()
    for q, key, ans in C.EVAL_QUESTIONS:
        db.add(EvalQuestion(eval_set_id=es.id, question=q, expected_answer=ans, expected_document_id=docs[key].id))
    for q in C.EVAL_NO_ANSWER:
        db.add(EvalQuestion(eval_set_id=es.id, question=q, expect_no_answer=True))
    db.flush()
    r1 = EvalRun(
        tenant_id=t1.id, eval_set_id=es.id, config_version_id=cfg.id, triggered_by="seed", created_at=datetime.now(UTC) - timedelta(days=30)
    )
    db.add(r1)
    db.flush()
    evaluation.execute_run(db, r1)
    cand = ConfigVersion(
        tenant_id=t1.id,
        version=2,
        chunk_size=40,
        chunk_overlap=0,
        top_k=2,
        min_score=cfg.min_score + 0.08,
        status="evaluating",
        note="Kleinere Abschnitte und strengere Schwelle testen",
        created_by=editor.id,
        created_at=datetime.now(UTC) - timedelta(days=6),
    )
    db.add(cand)
    db.flush()
    r2 = EvalRun(
        tenant_id=t1.id,
        eval_set_id=es.id,
        config_version_id=cand.id,
        triggered_by="config_change",
        started_by=editor.id,
        created_at=datetime.now(UTC) - timedelta(days=6),
    )
    db.add(r2)
    db.flush()
    evaluation.execute_run(db, r2)
    r3 = EvalRun(tenant_id=t1.id, eval_set_id=es.id, config_version_id=cfg.id, triggered_by="seed")
    db.add(r3)
    db.flush()
    evaluation.execute_run(db, r3)
    db.commit()
    log(f"eval: v1 {r1.hit_rate:.2f}, v2 {r2.hit_rate:.2f} → {cand.status} ({time.monotonic() - t0:.0f}s)")

    # ------------------------------------------------------------------ usage history (real pipeline, backdated)
    askers = [u for u in users if not u.is_demo and u.is_active]
    n_hist = 220
    own = [(named_users[f"demo.{key}"], q) for key, questions in C.DEMO_QUESTIONS.items() for q in questions]
    for i in range(n_hist + len(own)):
        if i < n_hist:
            u, q, when = rnd.choice(askers), rnd.choice(C.HISTORY_QUESTIONS), _office_time(rnd, 55)
        else:  # the demo accounts find a history of their own
            (u, q), when = own[i - n_hist], _office_time(rnd, 27)
        conv = Conversation(tenant_id=t1.id, user_id=u.id, title=q[:80], created_at=when)
        db.add(conv)
        db.flush()
        db.add(Message(conversation_id=conv.id, role="user", content=q, created_at=when))
        res = AnswerResult()
        for _ in run_answer(db, tenant_id=t1.id, question=q, user_id=u.id, channel="chat", result=res):
            pass
        from app.routers.chat import persist_assistant

        msg = persist_assistant(db, conv.id, res)
        msg.created_at = when + timedelta(seconds=2)
        if res.answered and rnd.random() < 0.35:
            good = rnd.random() < 0.82
            db.add(
                Feedback(
                    message_id=msg.id,
                    tenant_id=t1.id,
                    rating=1 if good else -1,
                    created_at=when,
                    reason="hilfreich" if good else rnd.choice(["unvollstaendig", "veraltet", "quelle_fehlt"]),
                )
            )
        if i % 25 == 0:
            db.flush()
    # backdate the usage and log rows written by the pipeline to the conversation time
    db.flush()
    db.execute(
        text("""
        UPDATE usage_records ur SET created_at = c.created_at, day = (c.created_at AT TIME ZONE 'UTC')::date
        FROM (SELECT m.created_at, row_number() OVER (ORDER BY m.id) rn FROM messages m WHERE m.role='assistant') c,
             (SELECT id, row_number() OVER (ORDER BY id) rn FROM usage_records) u
        WHERE ur.id = u.id AND u.rn = c.rn
    """)
    )
    db.execute(
        text("""
        UPDATE retrieval_logs rl SET created_at = c.created_at
        FROM (SELECT m.created_at, row_number() OVER (ORDER BY m.id) rn FROM messages m WHERE m.role='assistant') c,
             (SELECT id, row_number() OVER (ORDER BY id) rn FROM retrieval_logs) l
        WHERE rl.id = l.id AND l.rn = c.rn
    """)
    )
    # widget questions (anonymous)
    for q in [
        "Wie lange ist die Lieferzeit?",
        "Wie lange gilt die Garantie?",
        "Wie bestelle ich Ersatzteile?",
        "Liefern Sie nach Österreich?",
        "Gibt es Schulungen?",
        "Was kostet eine Bedienerschulung?",
        "Wann ist die Hotline erreichbar?",
    ] * 3:
        res = AnswerResult()
        for _ in run_answer(db, tenant_id=t1.id, question=q, user_id=None, channel="widget", result=res):
            pass
    db.flush()
    for entry in db.scalars(select(RetrievalLog).where(RetrievalLog.tenant_id == t1.id, RetrievalLog.channel == "widget")):
        day = datetime.now(BERLIN) - timedelta(days=rnd.randint(1, 30))
        entry.created_at = day.replace(hour=rnd.randint(8, 21), minute=rnd.randint(0, 59))
    db.commit()
    log(f"history: {n_hist + len(own)} questions ({time.monotonic() - t0:.0f}s)")

    # ------------------------------------------------------------------ tenant 2 (budget exhausted, isolation)
    t2 = Tenant(name="Kessling Logistik GmbH", slug="kessling", industry="Logistik (fiktiv)", city="Hafenstedt")
    db.add(t2)
    db.flush()
    g2 = Group(tenant_id=t2.id, name="Alle Mitarbeitenden", description="Jede Person im Unternehmen")
    db.add(g2)
    db.flush()
    for demo in (True, False):
        u = User(
            tenant_id=t2.id,
            email=f"{'demo.' if demo else ''}admin@kessling-logistik.example",
            first_name="Ralf",
            last_name="Kessling",
            department="Geschäftsführung",
            job_title="Geschäftsführer",
            role="admin",
            is_demo=demo,
            password_hash=demo_pw if demo else private_pw,
        )
        db.add(u)
        db.flush()
        db.add(GroupMember(group_id=g2.id, user_id=u.id))
    for _ in range(14):
        first, last = fake.first_name(), fake.last_name()
        u = User(
            tenant_id=t2.id,
            email=f"{_ascii(first)}.{_ascii(last)}@kessling-logistik.example",
            first_name=first,
            last_name=last,
            department=rnd.choice(["Disposition", "Lager", "Fuhrpark"]),
            job_title="Mitarbeitende",
            role="mitarbeiter",
            password_hash=staff_pw,
        )
        db.add(u)
        db.flush()
        db.add(GroupMember(group_id=g2.id, user_id=u.id))
    c2 = Collection(tenant_id=t2.id, name="Handbuch Logistik", description="Regeln für Lager und Disposition", visibility="restricted")
    db.add(c2)
    db.flush()
    db.add(CollectionPermission(collection_id=c2.id, group_id=g2.id))
    db.add(ConfigVersion(tenant_id=t2.id, version=1, status="active", min_score=score_floor()))
    for title, body in [
        (
            "Ladungssicherung",
            "Jede Ladung wird nach VDI 2700 gesichert. Der Fahrer prüft die Sicherung vor Abfahrt und dokumentiert sie in der App.",
        ),
        (
            "Lenk- und Ruhezeiten",
            "Die tägliche Lenkzeit beträgt höchstens neun Stunden, zweimal pro Woche zehn Stunden. Nach 4,5 Stunden ist eine Pause von 45 Minuten Pflicht.",
        ),
        ("Gefahrgut", "Gefahrguttransporte werden nur von Fahrern mit gültiger ADR-Bescheinigung durchgeführt."),
    ]:
        dd = ingest.add_document(
            db,
            tenant_id=t2.id,
            collection=c2,
            filename=f"{_ascii(title)}.md",
            data=f"# {title}\n\n{body}\n".encode(),
            title=title,
            user_id=None,
            enqueue=False,
        )
        ingest.index_document(db, dd)
    db.add(Budget(tenant_id=t2.id, monthly_limit_cents=100, per_user_daily_questions=50))
    db.add(RetentionPolicy(tenant_id=t2.id))
    month_day = date.today().replace(day=1)
    for k in range(6):
        db.add(
            UsageRecord(
                tenant_id=t2.id,
                user_id=None,
                channel="chat",
                task="answer",
                model="gpt-4.1",
                provider="stub",
                tokens_in=90_000,
                tokens_out=12_000,
                cost_microcents=(90_000 * 200 + 12_000 * 800) // 100,
                day=month_day + timedelta(days=min(k, max(0, date.today().day - 1))),
            )
        )

    # ------------------------------------------------------------------ audit trail samples
    admin = named_users["admin"]
    for days, action, label in [
        (40, "collection.permissions_set", "Personal (vertraulich)"),
        (30, "eval.run_started", "Golden Set Mitarbeiterwissen"),
        (6, "config.proposed", "Version 2"),
        (5, "budget.updated", "Monatsbudget"),
        (2, "article.published", "Lieferung nach Österreich und in die Schweiz"),
    ]:
        db.add(
            AuditEvent(
                tenant_id=t1.id,
                actor_id=admin.id if action != "config.proposed" else editor.id,
                actor_label=admin.full_name if action != "config.proposed" else editor.full_name,
                action=action,
                target_label=label,
                ip_masked="10.20.30.0",
                created_at=datetime.now(UTC) - timedelta(days=days),
            )
        )
    db.execute(update(IngestionJob).where(IngestionJob.status == "queued").values(status="done"))
    db.commit()
    log(f"seed done in {time.monotonic() - t0:.0f}s")
