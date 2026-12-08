"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  FileStack,
  FolderTree,
  Headset,
  MessageSquareText,
} from "lucide-react";
import Link from "next/link";
import { PageHeader, Panel, ProgressBar, Stat } from "@/components/app/page";
import { QueryView } from "@/components/app/states";
import { api, type S } from "@/lib/api";
import { number, percent } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { useSession } from "@/lib/session";

export default function Overview() {
  const me = useSession();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api<S<"Dashboard">>("/dashboard") });
  return (
    <>
      <PageHeader
        title={`Guten Tag, ${me.user.first_name}`}
        description={`${ROLE_LABEL[me.user.role]} · ${me.user.department} · ${me.tenant.name}`}
        actions={
          <Link
            href="/assistent"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <MessageSquareText className="size-4" aria-hidden /> Frage stellen
          </Link>
        }
      />
      <QueryView query={q} isEmpty={() => false}>
        {(d) => (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Freigegebene Sammlungen" value={number(d.readable_collections)} icon={FolderTree} tone="primary" />
              <Stat
                label="Meine Fragen heute"
                value={`${d.my_questions_today} / ${d.daily_limit}`}
                hint="Tageskontingent pro Person"
                icon={MessageSquareText}
                tone="ai"
              />
              {d.documents != null && (
                <Stat
                  label="Dokumente"
                  value={number(d.documents)}
                  hint={d.failed_documents ? `${d.failed_documents} mit Fehler` : "alle indexiert"}
                  icon={FileStack}
                  tone={d.failed_documents ? "warning" : "success"}
                  href="/dokumente"
                />
              )}
              {d.open_handovers != null && (
                <Stat label="Offene Übergaben" value={number(d.open_handovers)} icon={Headset} tone="warning" href="/uebergaben" />
              )}
              {d.answered_rate_7d != null && (
                <Stat
                  label="Beantwortet (7 Tage)"
                  value={percent(d.answered_rate_7d)}
                  icon={CheckCircle2}
                  tone="success"
                  href={me.capabilities.includes("analytics") ? "/analysen" : undefined}
                />
              )}
              {d.last_eval_hit_rate != null && (
                <Stat
                  label={`Trefferquote Konfiguration v${d.config_version}`}
                  value={percent(d.last_eval_hit_rate)}
                  hint="letzter Qualitätstest"
                  icon={ClipboardCheck}
                  tone="primary"
                  href="/qualitaet"
                />
              )}
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <Panel title="Beispielfragen für Ihre Rolle" description="Die Antworten hängen von Ihren Gruppen ab.">
                <ul className="space-y-2">
                  {d.suggestions.map((s) => (
                    <li key={s}>
                      <Link
                        href={`/assistent?frage=${encodeURIComponent(s)}`}
                        className="group flex items-center gap-3 rounded-xl border p-3 text-sm hover:border-primary/40"
                      >
                        <span className="flex-1">{s}</span>
                        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel title="Ihre Berechtigungen" description="Gruppen bestimmen, welche Sammlungen der Assistent für Sie durchsucht.">
                <ul className="flex flex-wrap gap-2">
                  {me.groups.map((g) => (
                    <li key={g.id} className="rounded-full bg-primary-soft px-3 py-1 text-sm text-primary">
                      {g.name}
                    </li>
                  ))}
                </ul>
                {d.budget_percent != null && (
                  <div className="mt-6">
                    <p className="mb-2 flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2">
                        <Coins className="size-4 text-muted-foreground" aria-hidden /> Monatsbudget KI
                      </span>
                      <span className="tabular">{Math.round(d.budget_percent)} %</span>
                    </p>
                    <ProgressBar
                      value={d.budget_percent / 100}
                      tone={d.budget_percent >= 90 ? "danger" : d.budget_percent >= 75 ? "warning" : "primary"}
                      label="Monatsbudget verbraucht"
                    />
                  </div>
                )}
                {me.user.is_demo && (
                  <p className="mt-6 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    Demo-Konto: Fragen und Bewertungen sind möglich, Änderungen an Inhalten und Einstellungen nicht.
                  </p>
                )}
              </Panel>
            </div>
          </div>
        )}
      </QueryView>
    </>
  );
}
