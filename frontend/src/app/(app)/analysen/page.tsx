"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Suspense } from "react";
import { BarChart } from "@/components/app/bar-chart";
import { PageHeader, Panel, Stat } from "@/components/app/page";
import { EmptyState, LoadingState, QueryView } from "@/components/app/states";
import { Blank, FilterRow, MarkBars } from "@/components/dashboard/parts";
import { Choice, useUrlState } from "@/components/viz";
import { api, type S } from "@/lib/api";
import { dayLong, dayShort, number, percent } from "@/lib/format";
import { FEEDBACK_REASON } from "@/lib/labels";

function useDays<T>(key: string, path: string, days: number) {
  return useQuery({ queryKey: [key, days], queryFn: () => api<T>(path, { query: { days } }) });
}

const RANGES = ["7", "30", "60", "90"] as const;

function Analytics() {
  const [range, setRange] = useUrlState("tage", "30", RANGES);
  const days = Number(range);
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
      />
      <FilterRow>
        <Choice label="Zeitraum" value={range} onChange={setRange} options={RANGES.map((value) => ({ value, label: `${value} Tage` }))} />
      </FilterRow>
      <div className="h-6" />
      <QueryView query={ov} isEmpty={() => false} loading={<LoadingState rows={2} />}>
        {(o) => (
          <div className="space-y-12">
            <div className="grid grid-cols-2 gap-x-8 gap-y-6 lg:grid-cols-3 xl:grid-cols-5">
              <Stat label="Fragen" value={number(o.questions)} />
              <Stat label="Beantwortet" value={percent(o.answered_rate)} hint={`${number(o.unanswered)} ohne Antwort`} />
              <Stat
                label="Positive Bewertungen"
                value={o.positive_feedback_rate == null ? "–" : percent(o.positive_feedback_rate)}
                hint={`${number(o.feedback_count)} Bewertungen`}
              />
              <Stat label="Antwortzeit (Ø)" value={`${number(o.avg_latency_ms)} ms`} />
              <Stat label="Website-Chat" value={number(o.widget_questions)} hint="öffentliche Fragen" />
            </div>
            <BarChart
              title="Fragen pro Tag"
              valueLabel="Fragen"
              partLabel="beantwortet"
              restLabel="ohne Antwort"
              format={(v) => number(v)}
              data={(o.daily as { day: string; questions: number; answered: number }[]).map((d) => ({
                label: dayLong(d.day),
                short: dayShort(d.day),
                value: d.questions,
                part: d.answered,
              }))}
            />
          </div>
        )}
      </QueryView>
      <div className="mt-14 grid gap-x-12 gap-y-14 lg:grid-cols-2">
        <Panel title="Häufigste Fragen" description="Je länger der Strich, desto öfter gefragt.">
          <QueryView query={top} loading={<LoadingState rows={4} />} empty={<EmptyState title="Noch keine Fragen" />}>
            {(rows) => (
              <MarkBars
                rows={rows.slice(0, 12).map((r) => ({ key: r.question, label: r.question, value: r.count, shown: number(r.count), note: `${percent(r.answered_rate)} beantwortet`, href: `/suche?q=${encodeURIComponent(r.question)}` }))}
              />
            )}
          </QueryView>
        </Panel>
        <Panel title="Unbeantwortete Fragen" description="Hier fehlen Dokumente oder Berechtigungen.">
          <QueryView query={un} loading={<LoadingState rows={4} />} empty={<Blank>Alles beantwortet.</Blank>}>
            {(rows) => (
              <ul className="divide-y">
                {rows.slice(0, 16).map((r) => (
                  <li key={r.question}>
                    <Link href={`/suche?q=${encodeURIComponent(r.question)}`} className="group flex items-baseline justify-between gap-4 py-[11px] text-[16px] leading-snug">
                      <span className="wavy group-hover:decoration-2">{r.question}</span>
                      <b className="font-medium">{r.count}</b>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Panel>
        <Panel
          title="Wissenslücken"
          description="Themen unbeantworteter Fragen, gruppiert nach Schlüsselbegriffen."
          actions={
            <Link href="/artikel" className="link text-[15px]">
              Artikel schreiben
            </Link>
          }
        >
          <QueryView query={gaps} loading={<LoadingState rows={3} />} empty={<EmptyState title="Keine Lücken erkannt" />}>
            {(rows) => (
              <ul className="divide-y">
                {rows.slice(0, 8).map((g) => (
                  <li key={g.topic} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3.5">
                    <p className="text-[20px] leading-tight font-medium tracking-[-0.025em]">
                      <span className="wavy">{g.topic}</span>
                    </p>
                    <b className="text-[17px] font-medium">{g.count}</b>
                    <p className="mt-2 text-[15px] text-muted-foreground">{[...new Set(g.examples)].slice(0, 2).join(" · ")}</p>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Panel>
        <Panel title="Rückmeldungen" description="Gründe für Bewertungen der Antworten.">
          <QueryView query={fb} loading={<LoadingState rows={3} />} empty={<Blank>Noch keine Rückmeldungen.</Blank>}>
            {(rows) => <MarkBars rows={[...rows].sort((a, b) => b.count - a.count).map((r) => ({ key: r.reason, label: FEEDBACK_REASON[r.reason] ?? r.reason, value: r.count, shown: number(r.count) }))} />}
          </QueryView>
        </Panel>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Analytics />
    </Suspense>
  );
}
