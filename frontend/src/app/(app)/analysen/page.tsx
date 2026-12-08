"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Globe, Lightbulb, MessageSquareText, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BarChart } from "@/components/app/bar-chart";
import { FilterSelect } from "@/components/app/data-table";
import { PageHeader, Panel, Stat, ToneBadge } from "@/components/app/page";
import { EmptyState, LoadingState, QueryView } from "@/components/app/states";
import { api, type S } from "@/lib/api";
import { fmtDate, number, percent } from "@/lib/format";
import { FEEDBACK_REASON } from "@/lib/labels";

function useDays<T>(key: string, path: string, days: number) {
  return useQuery({ queryKey: [key, days], queryFn: () => api<T>(path, { query: { days } }) });
}

function QuestionList({ rows }: { rows: S<"TopQuestion">[] }) {
  return (
    <ol className="divide-y text-sm">
      {rows.map((r, i) => (
        <li key={i} className="flex items-center gap-3 py-2">
          <span className="w-6 text-right text-xs text-muted-foreground tabular">{i + 1}.</span>
          <span className="min-w-0 flex-1 truncate" title={r.question}>
            {r.question}
          </span>
          <span className="text-xs text-muted-foreground tabular">{r.count}×</span>
          <ToneBadge tone={r.answered_rate >= 0.8 ? "success" : r.answered_rate >= 0.4 ? "warning" : "danger"}>{percent(r.answered_rate)}</ToneBadge>
        </li>
      ))}
    </ol>
  );
}

export default function Analytics() {
  const [days, setDays] = useState(30);
  const ov = useDays<S<"Overview">>("an-overview", "/analytics/overview", days);
  const top = useDays<S<"TopQuestion">[]>("an-top", "/analytics/top-questions", days);
  const un = useDays<S<"TopQuestion">[]>("an-unanswered", "/analytics/unanswered", days);
  const gaps = useDays<S<"Gap">[]>("an-gaps", "/analytics/gaps", days);
  const fb = useDays<S<"FeedbackRow">[]>("an-feedback", "/analytics/feedback", days);
  return (
    <>
      <PageHeader
        title="Analysen"
        description="Welche Fragen gestellt werden, was unbeantwortet bleibt und wo Wissen fehlt. Fragen werden ohne Personenbezug ausgewertet."
        actions={
          <FilterSelect
            label="Zeitraum"
            emptyLabel="Letzte 30 Tage"
            value={days === 30 ? "" : String(days)}
            onChange={(v) => setDays(Number(v || 30))}
            options={[
              { value: "7", label: "Letzte 7 Tage" },
              { value: "90", label: "Letzte 90 Tage" },
            ]}
          />
        }
      />
      <QueryView query={ov} isEmpty={() => false} loading={<LoadingState rows={2} />}>
        {(o) => (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <Stat label="Fragen" value={number(o.questions)} icon={MessageSquareText} tone="primary" />
              <Stat label="Beantwortet" value={percent(o.answered_rate)} hint={`${number(o.unanswered)} ohne Antwort`} icon={CheckCircle2} tone="success" />
              <Stat
                label="Positive Bewertungen"
                value={o.positive_feedback_rate == null ? "–" : percent(o.positive_feedback_rate)}
                hint={`${number(o.feedback_count)} Bewertungen`}
                icon={ThumbsUp}
                tone="ai"
              />
              <Stat label="Antwortzeit (Ø)" value={`${number(o.avg_latency_ms)} ms`} icon={Clock} tone="neutral" />
              <Stat label="Website-Chat" value={number(o.widget_questions)} hint="öffentliche Fragen" icon={Globe} tone="info" />
            </div>
            <Panel title="Fragen pro Tag">
              <BarChart
                title="Fragen pro Tag"
                valueLabel="Fragen"
                partLabel="davon beantwortet"
                format={(v) => number(v)}
                data={(o.daily as { day: string; questions: number; answered: number }[]).map((d) => ({
                  label: fmtDate(d.day),
                  short: d.day.slice(8, 10),
                  value: d.questions,
                  part: d.answered,
                }))}
              />
            </Panel>
          </div>
        )}
      </QueryView>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Häufigste Fragen">
          <QueryView query={top} loading={<LoadingState rows={4} />} empty={<EmptyState title="Noch keine Fragen" />}>
            {(rows) => <QuestionList rows={rows} />}
          </QueryView>
        </Panel>
        <Panel title="Unbeantwortete Fragen" description="Hier fehlen Dokumente oder Berechtigungen.">
          <QueryView query={un} loading={<LoadingState rows={4} />} empty={<EmptyState title="Alles beantwortet" />}>
            {(rows) => <QuestionList rows={rows} />}
          </QueryView>
        </Panel>
        <Panel
          title={
            <span className="flex items-center gap-2">
              <Lightbulb className="size-4 text-warning" aria-hidden /> Wissenslücken
            </span>
          }
          description="Themen unbeantworteter Fragen, gruppiert nach Schlüsselbegriffen."
          actions={
            <Link href="/artikel" className="text-sm text-primary hover:underline">
              Artikel schreiben
            </Link>
          }
        >
          <QueryView query={gaps} loading={<LoadingState rows={3} />} empty={<EmptyState title="Keine Lücken erkannt" />}>
            {(rows) => (
              <ul className="space-y-3">
                {rows.map((g) => (
                  <li key={g.topic} className="rounded-xl border p-3 text-sm">
                    <p className="flex items-center gap-2 font-medium">
                      {g.topic} <ToneBadge tone="warning">{g.count}×</ToneBadge>
                    </p>
                    <p className="mt-1 text-muted-foreground">{g.examples.slice(0, 2).join(" · ")}</p>
                    <p className="mt-1 text-xs">{g.suggestion}</p>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Panel>
        <Panel title="Rückmeldungen" description="Gründe für Bewertungen der Antworten.">
          <QueryView query={fb} loading={<LoadingState rows={3} />} empty={<EmptyState title="Noch keine Rückmeldungen" />}>
            {(rows) => {
              const max = Math.max(1, ...rows.map((r) => r.count));
              return (
                <ul className="space-y-2 text-sm">
                  {rows.map((r) => (
                    <li key={r.reason} className="grid grid-cols-[140px_1fr_40px] items-center gap-3">
                      <span>{FEEDBACK_REASON[r.reason] ?? r.reason}</span>
                      <span className="h-2 rounded-full bg-muted">
                        <span className="block h-2 rounded-full bg-primary" style={{ width: `${(r.count / max) * 100}%` }} />
                      </span>
                      <span className="text-right tabular">{r.count}</span>
                    </li>
                  ))}
                </ul>
              );
            }}
          </QueryView>
        </Panel>
      </div>
    </>
  );
}
