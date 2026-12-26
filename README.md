# WissensPilot

**Wissensassistent mit Berechtigungen für mittelständische Unternehmen in Deutschland.**
Mitarbeitende stellen Fragen in normaler Sprache und bekommen Antworten aus Richtlinien, Handbüchern und
Produktdokumentation, immer mit Quellenangabe bis zur Fundstelle. Jede Person sieht nur, was für ihre Gruppen
freigegeben ist, und das gilt schon in der Datenbankabfrage, nicht erst in der Oberfläche. Dazu ein
Website-Chat für Kunden mit Übergabe an den Kundenservice, eine Qualitätsprüfung mit festem Testsatz und
eine Kostenkontrolle mit Monatsbudget.

> Portfolio-Projekt. Die Unternehmen **Brakmann Maschinenbau GmbH** (Lindenfeld) und **Kessling Logistik GmbH**,
> alle Personen und alle Dokumente sind frei erfunden. Domains enden auf `.example`.

**Live-Demo:** https://wissenspilot.152-239-127-121.sslip.io — Ein-Klick-Anmeldung für jede Rolle,
im Backend schreibgeschützt, jede Nacht um 04:50 Uhr (Berlin) zurückgesetzt. Zugänge: [DEMO_USERS.md](DEMO_USERS.md).

*English summary at the end.*

![Assistent mit Quellenangabe](docs/screenshots/assistent.png)

## Der Kernablauf

```
Dokument hochladen ─▶ Text je Seite (PDF, DOCX, HTML, Markdown) ─▶ Abschnitte ─▶ Embeddings + Volltextindex
                                                                                       │
Frage ─▶ Hybride Suche (pgvector + deutsche Volltextsuche, RRF) ── nur freigegebene Sammlungen ──┘
                │
                ▼
     Antwort nur aus gefundenen Passagen, jede Aussage mit [n] ─▶ Fundstelle öffnen (markierte Passage)
                │
     keine passende Quelle ─▶ „Keine Antwort in freigegebenen Quellen“ (statt zu raten)
```

Feste Regeln, die das Backend durchsetzt:

- Der Berechtigungsfilter (Sammlung öffentlich, für eine Gruppe der Person oder für die Person selbst freigegeben) steht in der SQL-Abfrage der Suche. Ein Dokument ohne Freigabe wird weder gefunden noch zitiert noch heruntergeladen (404).
- Ohne Fundstelle oberhalb der Relevanzschwelle gibt es keine Antwort. Der Assistent erfindet nichts.
- Mandantentrennung: Jede Abfrage ist auf das Unternehmen der angemeldeten Person beschränkt.
- Eine neue Suchkonfiguration geht nur live, wenn sie im Testsatz nicht mehr als 5 Prozentpunkte Trefferquote verliert (Regression-Gate).
- Jeder Modellaufruf wird mit Tokens und Kosten gebucht. Ist das Monatsbudget des Unternehmens oder das tägliche Limit aufgebraucht, gibt es keine neuen Antworten. Suche und Indexierung laufen weiter.
- Demo-Konten sind schreibgeschützt (`403 demo_read_only`), Rollenrechte werden bei jeder Anfrage geprüft (`403 forbidden`).

## Funktionen

| Modul | Was es kann |
| --- | --- |
| Übersicht | Startseite je Rolle: das Archiv als Wand aus Dokumenttiteln, gelb ist lesbar, schwarz ist gesperrt, ein Strich darunter zeigt genutzte Quellen; dazu Fragen pro Tag, Lücken und für den Kundenservice die wartenden Anfragen |
| Assistent | Antworten per Streaming (SSE), jeder Satz ist mit seiner markierten Quelle verbunden, Fundstelle mit Seite und Abschnitt, Verlauf, Feedback mit Grund |
| Suche | Hybride Suche über alle freigegebenen Dokumente, Treffer mit Ausschnitt |
| Inhalte | Sammlungen mit Sichtbarkeit (öffentlich, intern, Gruppen), Dokumente mit Versionen, Status der Indexierung, Neu-Indexierung, Quellen-Synchronisation |
| Qualität | Testsatz mit erwarteten Fundstellen, Testläufe pro Konfiguration, Trefferquote und Trend, Regression-Gate |
| Kundenservice | Website-Chat als einbettbares Widget (nur öffentliche Sammlungen), Übergabe an Menschen, Antwortvorlagen, Artikel |
| Auswertung | Häufige Fragen, unbeantwortete Fragen als Lücken in der Wissensbasis, Feedback, Kosten nach Tag und Modell |
| Verwaltung | Benutzer und Gruppen, Einstellungen, Aufbewahrungsfristen, API-Schlüssel, Audit-Log |
| Datenschutz | Datenauskunft (Art. 15) als JSON, Löschung des eigenen Verlaufs, automatische Löschung nach Frist, PII-Maskierung in Protokollen |

**Rollen:** Administration · Redaktion · Kundenservice · Mitarbeiter/in. Eine Plattform-Superadministration gibt es nicht.

| | |
| --- | --- |
| ![Qualität](docs/screenshots/qualitaet.png) | ![Übersicht](docs/screenshots/uebersicht.png) |
| ![Website-Chat](docs/screenshots/widget.png) | ![Kosten](docs/screenshots/kosten.png) |

## Technik

- **API:** Python 3.12, FastAPI, SQLAlchemy 2 + psycopg 3, Alembic, uv; Fehler nach RFC 9457 mit `code`
- **Suche:** PostgreSQL 16 mit pgvector (HNSW) und `tsvector('german')`, verbunden per Reciprocal Rank Fusion; Embeddings lokal mit fastembed (`paraphrase-multilingual-MiniLM-L12-v2`, 384 Dimensionen), dadurch verlassen Dokumente das System nicht
- **Antworten:** Anbieter-Schnittstelle mit OpenAI und einem deterministischen, extraktiven Fallback (Tests, CI und Demo laufen ohne Schlüssel)
- **Hintergrundarbeit:** Auftragswarteschlange in Postgres (`FOR UPDATE SKIP LOCKED`) statt eines zusätzlichen Brokers; nächtlicher Demo-Reset, Löschfristen, Quellen-Synchronisation
- **Web:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, TanStack Query, Radix UI; Typen aus `docs/openapi.json`
- **Sicherheit:** Argon2id, httpOnly-Cookies (Access 15 min, Refresh mit Rotation und Erkennung von Wiederverwendung), Origin-Prüfung, Rate-Limits, CSP, Uploads per Inhaltsprüfung
- **Tests:** pytest gegen echtes Postgres; Playwright für den Hauptablauf, unberechtigten Zugriff und Barrierefreiheit (axe, WCAG 2.1 AA)
- **Betrieb:** Docker Compose hinter Caddy, schreibgeschützte Container ohne Capabilities, CI mit Lint, Typprüfung, Tests, Audit und Secret-Scan

## Lokal starten

Voraussetzungen: PostgreSQL 16 mit pgvector, Python 3.12 mit uv, Node.js 22.

```bash
# Datenbank (einmalig, als Superuser): siehe deploy/init-db.sql.example
cd api
cp .env.example .env            # Werte eintragen
uv sync
uv run python -m app.cli migrate
uv run python -m app.cli seed --yes
uv run uvicorn app.main:create_app --factory --port 8890   # API
uv run python -m app.worker                                # Indexierung und Zeitpläne (zweites Terminal)

cd ../frontend
cp .env.example .env.local
npm ci && npm run dev           # http://localhost:3890
```

Tests:

```bash
cd api && uv run pytest -q
cd frontend && E2E_PASSWORD=<SEED_PASSWORD> npx playwright test --project=desktop
```

## Betrieb

`deploy/docker-compose.yml` startet API, Worker und Web im Netzwerk eines vorhandenen Reverse-Proxys mit
gemeinsamem Postgres. Geheimnisse stehen nur in `deploy/.env` auf dem Server (Vorlage: `deploy/.env.example`).
Das Embedding-Modell wird beim Bauen ins Image geladen, die Container laufen danach ohne Internetzugriff auf Modelle.

## Datenschutz und KI-Hinweise

- Nur synthetische Daten. An externe Modelle gehen höchstens Frage und gefundene Passagen, nie ganze Dokumente.
- Die Oberfläche kennzeichnet KI-Antworten (KI-Verordnung, Transparenz) und verlinkt immer die Quelle.
- Impressum, Datenschutz, KI-Hinweise und Erklärung zur Barrierefreiheit sind als Seiten enthalten.

---

## English summary

WissensPilot is a permission-aware RAG knowledge assistant for German mid-sized companies. Answers come only
from documents the user may read (the permission filter is part of the SQL retrieval query), every statement
cites its source down to the highlighted passage, and when nothing relevant is found it says so instead of
guessing. It includes an embeddable customer chat with human handover, an evaluation suite with a regression
gate for retrieval configurations, and per-call cost tracking with a daily budget. Stack: FastAPI, PostgreSQL
with pgvector and German full-text search (RRF hybrid), local multilingual embeddings, Next.js 15. All companies,
people and documents are fictional.
