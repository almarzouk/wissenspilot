"use client";

import {
  ArrowRight,
  BadgeCheck,
  ClipboardCheck,
  FileLock2,
  FileSearch,
  Gauge,
  Headset,
  Quote,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { DEMO_ROLES, useDemoLogin } from "@/lib/demo";

const features = [
  {
    icon: FileLock2,
    title: "Berechtigungen pro Dokument",
    text: "Gruppen und Sammlungen steuern, wer was lesen darf. Der Filter sitzt direkt in der Datenbankabfrage, nicht erst in der Oberfläche.",
  },
  {
    icon: Quote,
    title: "Antworten mit Quellen",
    text: "Jede Aussage trägt eine Nummer. Ein Klick öffnet die Seite im Original und markiert die Passage.",
  },
  {
    icon: FileSearch,
    title: "Hybride Suche",
    text: "Bedeutungssuche mit pgvector und deutsche Volltextsuche, zusammengeführt mit Reciprocal Rank Fusion.",
  },
  {
    icon: ClipboardCheck,
    title: "Qualität messbar",
    text: "Ein Testsatz prüft jede neue Konfiguration. Wird sie schlechter, bleibt die alte aktiv.",
  },
  {
    icon: Headset,
    title: "Website-Chat mit Übergabe",
    text: "Öffentliche Fragen beantwortet ein Widget aus freigegebenen FAQ. Bei Bedarf übernimmt der Kundenservice.",
  },
  {
    icon: Gauge,
    title: "Kosten unter Kontrolle",
    text: "Budgets je Mandant und Person, Modell-Routing je Aufgabe und ein hartes Tageslimit für externe Modelle.",
  },
];

export default function Landing() {
  const demo = useDemoLogin();
  const quick = DEMO_ROLES.filter((r) => r.role === "personal" || r.role === "vertrieb");
  return (
    <>
      <section className="border-b bg-gradient-to-b from-card to-background">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 lg:grid-cols-[1.15fr_1fr] lg:py-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-ai-soft px-3 py-1 text-xs font-medium text-ai">
              <Sparkles className="size-3.5" aria-hidden /> Unternehmenswissen mit Quellen
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              Fragen stellen, Antworten belegen, nur aus freigegebenen Dokumenten.
            </h1>
            <p className="mt-4 max-w-xl text-lg text-muted-foreground">
              WissensPilot macht Handbücher, Richtlinien und Produktunterlagen
              durchsuchbar. Wer keine Berechtigung hat, bekommt auch keine
              Antwort daraus.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-6 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                Demo ansehen <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                href="/widget-demo"
                className="inline-flex h-11 items-center gap-2 rounded-xl border bg-card px-6 text-sm font-medium hover:bg-accent"
              >
                Website-Chat testen
              </Link>
            </div>
          </div>
          <div className="rounded-2xl border bg-card p-6 shadow-[var(--shadow-card)]">
            <p className="text-sm font-semibold">Gleiche Frage, andere Berechtigung</p>
            <p className="mt-1 text-sm text-muted-foreground">
              „Wie beantrage ich ein Sabbatical?“ steht nur in den vertraulichen
              Personal-Richtlinien. Probieren Sie beide Konten aus:
            </p>
            <ul className="mt-4 space-y-3">
              {quick.map((r) => (
                <li key={r.role}>
                  <button
                    type="button"
                    onClick={() => demo.demoLogin(r.role)}
                    disabled={!!demo.busy}
                    className="group flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors hover:border-primary/40 disabled:opacity-60"
                  >
                    <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
                      <r.icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{r.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {demo.busy === r.role ? "Anmeldung läuft …" : r.text}
                      </span>
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            {demo.error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {demo.error}
              </p>
            )}
            <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-3.5" aria-hidden /> Demo-Konten sind schreibgeschützt.
            </p>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-2xl font-semibold tracking-tight">Was die Demo zeigt</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <li key={f.title} className="rounded-2xl border bg-card p-5 shadow-[var(--shadow-card)]">
              <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
                <f.icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-3 font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
          <BadgeCheck className="size-4 text-success" aria-hidden /> 118 Dokumente, 119
          Mitarbeitende, 8 Sammlungen und 2 Mandanten, alles frei erfunden.
        </p>
      </section>
    </>
  );
}
