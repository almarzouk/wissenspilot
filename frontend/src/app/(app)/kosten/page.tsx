"use client";

import { useQuery } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";
import { useState } from "react";
import { BarChart } from "@/components/app/bar-chart";
import { DataTable, type Column } from "@/components/app/data-table";
import { Field, FormDialog, selectClass, useAction } from "@/components/app/form";
import { PageHeader, Panel, ProgressBar, Stat, ToneBadge } from "@/components/app/page";
import { LoadingState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type S } from "@/lib/api";
import { addDaysIso, cents, dayLong, dayShort, money, number, percent } from "@/lib/format";
import { TASK_LABEL } from "@/lib/labels";

/** Die letzten 30 Tage lückenlos: Tage ohne Fragen kosten nichts und bleiben sichtbar. */
function everyDay(rows: S<"DailyUsage">[]) {
  const by = new Map(rows.map((r) => [r.day, r]));
  return Array.from({ length: 30 }, (_, i) => {
    const day = addDaysIso(i - 29);
    return by.get(day) ?? { day, cost_cents: 0, questions: 0, tokens: 0 };
  });
}

function BudgetDialog({ s }: { s: S<"UsageSummary"> }) {
  const [f, setF] = useState({
    monthly_limit_cents: s.monthly_limit_cents,
    per_user_daily_questions: s.per_user_daily_questions,
    alert_threshold: s.alert_threshold,
  });
  const save = useAction(() => api("/budget", { method: "PUT", body: f }), { success: "Budget gespeichert.", invalidate: [["usage-summary"]] });
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <Settings2 /> Budget
        </Button>
      }
      title="Budget und Limits"
      submitLabel="Speichern"
      pending={save.isPending}
      onSubmit={() => save.mutateAsync()}
    >
      <Field label="Monatsbudget (€)" htmlFor="b-m">
        <Input
          id="b-m"
          type="number"
          min={0}
          value={f.monthly_limit_cents / 100}
          onChange={(e) => setF({ ...f, monthly_limit_cents: Math.round(Number(e.target.value) * 100) })}
        />
      </Field>
      <Field label="Fragen pro Person und Tag" htmlFor="b-u">
        <Input id="b-u" type="number" min={1} value={f.per_user_daily_questions} onChange={(e) => setF({ ...f, per_user_daily_questions: Number(e.target.value) })} />
      </Field>
      <Field label="Warnschwelle (%)" htmlFor="b-a">
        <Input id="b-a" type="number" min={10} max={100} value={f.alert_threshold} onChange={(e) => setF({ ...f, alert_threshold: Number(e.target.value) })} />
      </Field>
    </FormDialog>
  );
}

function Routes() {
  const q = useQuery({ queryKey: ["models"], queryFn: () => api<S<"ModelsOut">>("/models") });
  const save = useAction((routes: S<"RouteOut">[]) => api("/models/routes", { method: "PUT", body: { routes } }), {
    success: "Modell-Routing gespeichert.",
    invalidate: [["models"]],
  });
  return (
    <Panel title="Modelle und Routing" description="Jede Aufgabe nutzt ein eigenes Modell. Günstige Modelle für einfache Aufgaben senken die Kosten.">
      <QueryView query={q} isEmpty={() => false} loading={<LoadingState rows={3} />}>
        {(m) => (
          <div className="space-y-5">
            <p className="text-sm">
              Anbieter: <ToneBadge tone={m.provider === "stub" ? "neutral" : "ai"}>{m.provider === "stub" ? "Demo-Generator (ohne Kosten)" : m.provider}</ToneBadge>
            </p>
            <ul className="space-y-3">
              {m.routes.map((r) => (
                <li key={r.task} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <label htmlFor={`route-${r.task}`} className="flex-1 text-sm font-medium">
                    {TASK_LABEL[r.task] ?? r.task}
                  </label>
                  <select
                    id={`route-${r.task}`}
                    className={`${selectClass} sm:w-64`}
                    value={r.model}
                    onChange={(e) => save.mutate(m.routes.map((x) => (x.task === r.task ? { ...x, model: e.target.value } : x)))}
                  >
                    {m.catalog.map((c) => (
                      <option key={c.model} value={c.model}>
                        {c.model}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            <table className="w-full text-sm [&_th]:align-bottom [&_th]:whitespace-normal">
              <caption className="sr-only">Preise je Modell</caption>
              <thead className="text-left text-[14px] text-muted-foreground">
                <tr>
                  <th className="py-1 font-medium">Modell</th>
                  <th className="py-1 text-right font-medium">Eingabe / 1 Mio. Tokens</th>
                  <th className="py-1 text-right font-medium">Ausgabe / 1 Mio. Tokens</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {m.catalog.map((c) => (
                  <tr key={c.model}>
                    <td className="py-1.5">
                      {c.model}
                      <span className="block text-[13px] text-muted-foreground">{c.description}</span>
                    </td>
                    <td className="py-1.5 text-right tabular">{money(c.input_cents_per_million)}</td>
                    <td className="py-1.5 text-right tabular">{money(c.output_cents_per_million)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </QueryView>
    </Panel>
  );
}

export default function Costs() {
  const sum = useQuery({ queryKey: ["usage-summary"], queryFn: () => api<S<"UsageSummary">>("/usage/summary") });
  const daily = useQuery({ queryKey: ["usage-daily"], queryFn: () => api<S<"DailyUsage">[]>("/usage/daily", { query: { days: 30 } }) });
  const users = useQuery({ queryKey: ["usage-users"], queryFn: () => api<S<"UserUsage">[]>("/usage/by-user") });
  const cols: Column<S<"UserUsage">>[] = [
    { key: "n", header: "Person", primary: true, cell: (u) => u.name },
    { key: "d", header: "Abteilung", cell: (u) => u.department },
    { key: "q", header: "Fragen", align: "right", cell: (u) => <span className="tabular">{number(u.questions)}</span> },
    { key: "t", header: "Tokens", align: "right", hideOnMobile: true, cell: (u) => <span className="tabular">{number(u.tokens)}</span> },
    { key: "c", header: "Kosten", align: "right", cell: (u) => <span className="tabular">{cents(u.cost_cents)}</span> },
  ];
  return (
    <>
      <PageHeader
        title="Kosten"
        description="Verbrauch und Budget dieses Monats. Bei aufgebrauchtem Budget beantwortet der Assistent keine Fragen mehr."
        actions={sum.data && <BudgetDialog s={sum.data} />}
      />
      <QueryView query={sum} isEmpty={() => false} loading={<LoadingState rows={2} />}>
        {(s) => (
          <div className="space-y-10">
            {s.estimated && (
              <p className="text-[16px]">
                <span className="hl hl-lines">Demo-Modus: Gerechnet wird mit den Listenpreisen der Modelle, echte Kosten fallen nicht an.</span>
              </p>
            )}
            <div className="grid grid-cols-2 gap-x-8 gap-y-6 xl:grid-cols-4">
              <Stat label="Kosten im Monat" value={cents(s.month_cost_cents)} hint={`von ${money(s.monthly_limit_cents)}`} />
              <Stat label="Fragen im Monat" value={number(s.questions)} />
              <Stat label="Tokens" value={number(s.tokens_in + s.tokens_out)} hint={`${number(s.tokens_in)} ein · ${number(s.tokens_out)} aus`} />
              <Stat label="Limit pro Person" value={`${s.per_user_daily_questions} / Tag`} />
            </div>
            <Panel title="Monatsbudget">
              <div className="mb-2 flex justify-between text-sm">
                <span>{percent(s.month_percent / 100, s.month_percent < 1 ? 2 : 0)} verbraucht</span>
                <span className="text-muted-foreground">Warnung ab {s.alert_threshold} %</span>
              </div>
              <ProgressBar
                value={s.month_percent / 100}
                tone={s.month_percent >= 100 ? "danger" : s.month_percent >= s.alert_threshold ? "warning" : "primary"}
                label="Monatsbudget"
              />
            </Panel>
          </div>
        )}
      </QueryView>
      <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-12 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        <div>
          <QueryView query={daily} loading={<LoadingState rows={3} />}>
            {(rows) => (
              <BarChart
                title="Kosten pro Tag"
                note="Die letzten 30 Tage, in Cent."
                valueLabel="Kosten"
                format={(v) => cents(v)}
                data={everyDay(rows).map((d) => ({ label: dayLong(d.day), short: dayShort(d.day), value: d.cost_cents, detail: `${d.questions} Fragen` }))}
              />
            )}
          </QueryView>
        </div>
        <Routes />
      </div>
      <h2 className="mt-14 mb-3 text-[22px] font-medium tracking-[-0.025em]">Verbrauch nach Person</h2>
      <QueryView query={users}>{(rows) => <DataTable columns={cols} rows={rows.slice(0, 20)} rowKey={(r) => r.user_id ?? r.name} caption="Verbrauch nach Person" />}</QueryView>
    </>
  );
}
