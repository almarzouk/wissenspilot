"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, FlaskConical, Play, Plus, XCircle } from "lucide-react";
import { Suspense, useState } from "react";
import { BarChart } from "@/components/app/bar-chart";
import { Field, FormDialog, useAction } from "@/components/app/form";
import { PageHeader, Panel, StatusBadge, ToneBadge } from "@/components/app/page";
import { LoadingState, QueryView } from "@/components/app/states";
import { UrlTabs, useTab } from "@/components/app/url-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, type S } from "@/lib/api";
import { fmtDateTime, percent } from "@/lib/format";
import { CONFIG_STATUS, RUN_STATUS } from "@/lib/labels";
import { cn } from "@/lib/utils";

type Set = S<"EvalSetOut">;
type Run = S<"RunOut">;
type Config = S<"ConfigOut">;

const pct = (v: number | null | undefined) => (v == null ? "–" : percent(v, 0));

function useSets() {
  return useQuery({ queryKey: ["eval-sets"], queryFn: () => api<Set[]>("/eval-sets") });
}

/* ------------------------------------------------------------ Konfigurationen */

function ProposeConfig({ setId, active }: { setId: string; active?: Config }) {
  const [f, setF] = useState({
    chunk_size: active?.chunk_size ?? 160,
    chunk_overlap: active?.chunk_overlap ?? 30,
    top_k: active?.top_k ?? 5,
    min_score: active?.min_score ?? 0.48,
    note: "",
  });
  const create = useAction(() => api("/configs", { method: "POST", body: { ...f, eval_set_id: setId } }), {
    success: "Kandidat angelegt. Der Qualitätstest läuft, danach wird automatisch entschieden.",
    invalidate: [["configs"], ["eval-runs"]],
  });
  const num = (k: keyof typeof f, label: string, step = 1) => (
    <Field label={label} htmlFor={`cfg-${k}`}>
      <Input
        id={`cfg-${k}`}
        type="number"
        step={step}
        value={f[k] as number}
        onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })}
      />
    </Field>
  );
  return (
    <FormDialog
      trigger={
        <Button>
          <Plus /> Konfiguration testen
        </Button>
      }
      title="Neue Konfiguration vorschlagen"
      description="Der Kandidat wird gegen den Testsatz geprüft. Liegt die Trefferquote mehr als die erlaubte Abweichung unter der aktiven Version, wird er abgelehnt."
      submitLabel="Testen"
      pending={create.isPending}
      onSubmit={() => create.mutateAsync()}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {num("chunk_size", "Abschnittsgröße (Wörter)")}
        {num("chunk_overlap", "Überlappung (Wörter)")}
        {num("top_k", "Quellen pro Antwort")}
        {num("min_score", "Mindest-Relevanz", 0.01)}
      </div>
      <Field label="Notiz" htmlFor="cfg-note">
        <Input id="cfg-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </Field>
    </FormDialog>
  );
}

function Configs() {
  const sets = useSets();
  const q = useQuery({
    queryKey: ["configs"],
    queryFn: () => api<Config[]>("/configs"),
    refetchInterval: (x) => (x.state.data?.some((c) => c.status === "evaluating") ? 2500 : false),
  });
  const activate = useAction((id: string) => api(`/configs/${id}/activate`, { method: "POST" }), {
    success: "Konfiguration aktiviert.",
    invalidate: [["configs"]],
  });
  const active = q.data?.find((c) => c.status === "active");
  const setId = sets.data?.[0]?.id;
  return (
    <Panel
      title="Konfigurationen"
      description="Versionierte Einstellungen für Zerlegung und Suche. Aktiv ist immer genau eine."
      actions={setId ? <ProposeConfig setId={setId} active={active} /> : null}
      bodyClassName="p-0"
    >
      <QueryView query={q} loading={<LoadingState className="p-5" rows={3} />}>
        {(list) => (
          <ul className="divide-y">
            {list.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    Version {c.version} <StatusBadge map={CONFIG_STATUS} value={c.status} />
                  </p>
                  <p className="text-sm text-muted-foreground tabular">
                    Abschnitte {c.chunk_size}/{c.chunk_overlap} Wörter · {c.top_k} Quellen · Relevanz ≥ {c.min_score.toFixed(2)}
                    {c.note ? ` · ${c.note}` : ""}
                  </p>
                  {c.decision && <p className="mt-1 text-sm">{c.decision}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm tabular">Trefferquote {pct(c.hit_rate)}</span>
                  {c.status !== "active" && c.status !== "evaluating" && c.status !== "rejected" && (
                    <Button variant="outline" size="sm" onClick={() => activate.mutate(c.id)}>
                      Aktivieren
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </Panel>
  );
}

/* ------------------------------------------------------------ Testläufe */

function RunDetail({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["eval-run", id], queryFn: () => api<S<"RunDetail">>(`/eval-runs/${id}`) });
  if (q.isPending) return <LoadingState rows={3} />;
  if (!q.data) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Ergebnisse pro Frage</caption>
        <thead className="text-left text-xs text-muted-foreground uppercase">
          <tr>
            <th className="py-2 pr-3 font-medium">Frage</th>
            <th className="py-2 pr-3 font-medium">Erwartete Quelle</th>
            <th className="py-2 pr-3 font-medium">Treffer</th>
            <th className="py-2 font-medium">Rang</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {q.data.results.map((r) => (
            <tr key={r.question_id}>
              <td className="py-2 pr-3">{r.question}</td>
              <td className="py-2 pr-3 text-muted-foreground">{r.expect_no_answer ? "Keine Antwort erwartet" : r.expected_document_title}</td>
              <td className="py-2 pr-3">
                {r.hit ? (
                  <CheckCircle2 className="size-4 text-success" aria-label="Treffer" />
                ) : (
                  <XCircle className="size-4 text-destructive" aria-label="Kein Treffer" />
                )}
              </td>
              <td className="py-2 tabular">{r.rank ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Runs() {
  const sets = useSets();
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["eval-runs"],
    queryFn: () => api<Run[]>("/eval-runs"),
    refetchInterval: (x) => (x.state.data?.some((r) => r.status === "queued" || r.status === "running") ? 2500 : false),
  });
  const setId = sets.data?.[0]?.id;
  const trend = useQuery({
    queryKey: ["quality-trend", setId],
    queryFn: () => api<S<"TrendPoint">[]>("/quality/trend", { query: { eval_set_id: setId } }),
    enabled: !!setId,
  });
  const start = useAction(() => api("/eval-runs", { method: "POST", body: { eval_set_id: sets.data![0]!.id } }), {
    success: "Testlauf gestartet.",
    invalidate: [["eval-runs"], ["quality-trend"]],
  });
  return (
    <div className="space-y-6">
      {trend.data && trend.data.length > 0 && (
        <Panel title="Trefferquote im Zeitverlauf">
          <BarChart
            title="Trefferquote je Testlauf"
            valueLabel="Trefferquote"
            format={(v) => percent(v)}
            data={trend.data.map((t) => ({
              label: `${fmtDateTime(t.at)} · v${t.config_version}`,
              short: `v${t.config_version}`,
              value: t.hit_rate,
            }))}
          />
        </Panel>
      )}
      <Panel
        title="Testläufe"
        description="Trefferquote: erwartete Quelle unter den ersten Treffern. MRR: wie weit oben. Keine-Antwort: richtig abgelehnte Fragen."
        actions={
          <Button onClick={() => start.mutate()} disabled={!sets.data?.length || start.isPending}>
            <Play /> Test mit aktiver Version
          </Button>
        }
        bodyClassName="p-0"
      >
        <QueryView query={q} loading={<LoadingState className="p-5" rows={3} />}>
          {(runs) => (
            <ul className="divide-y">
              {runs.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-left hover:bg-accent/50"
                    aria-expanded={open === r.id}
                    onClick={() => setOpen(open === r.id ? null : r.id)}
                  >
                    <StatusBadge map={RUN_STATUS} value={r.status} />
                    <span className="font-medium">Version {r.config_version}</span>
                    <span className="text-sm tabular">Treffer {pct(r.hit_rate)}</span>
                    <span className="text-sm tabular">MRR {r.mrr == null ? "–" : r.mrr.toFixed(2)}</span>
                    <span className="text-sm tabular">Keine-Antwort {pct(r.no_answer_accuracy)}</span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {r.question_count} Fragen · {fmtDateTime(r.created_at)}
                    </span>
                    <ChevronDown className={cn("size-4 transition-transform", open === r.id && "rotate-180")} aria-hidden />
                  </button>
                  {open === r.id && r.status === "done" && (
                    <div className="border-t bg-muted/30 px-5 py-3">
                      <RunDetail id={r.id} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </QueryView>
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------ Testsatz */

function Questions() {
  const sets = useSets();
  const setId = sets.data?.[0]?.id;
  const q = useQuery({ queryKey: ["eval-set", setId], queryFn: () => api<S<"EvalSetDetail">>(`/eval-sets/${setId}`), enabled: !!setId });
  const [f, setF] = useState({ question: "", expected_answer: "", expect_no_answer: false });
  const add = useAction(() => api(`/eval-sets/${setId}/questions`, { method: "POST", body: f }), {
    success: "Frage ergänzt.",
    invalidate: [["eval-set", setId!]],
    onSuccess: () => setF({ question: "", expected_answer: "", expect_no_answer: false }),
  });
  const remove = useAction((id: string) => api(`/eval-questions/${id}`, { method: "DELETE" }), { invalidate: [["eval-set", setId!]] });
  return (
    <QueryView query={q} isEmpty={() => false}>
      {(s) => (
        <Panel
          title={s.name}
          description={`${s.question_count} Fragen · erlaubte Verschlechterung ${percent(s.max_regression)}`}
          actions={
            <FormDialog
              trigger={
                <Button>
                  <Plus /> Frage ergänzen
                </Button>
              }
              title="Testfrage ergänzen"
              submitLabel="Speichern"
              pending={add.isPending}
              disabled={f.question.trim().length < 5}
              onSubmit={() => add.mutateAsync()}
            >
              <Field label="Frage" htmlFor="q-q" required>
                <Input id="q-q" value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} />
              </Field>
              <Field label="Erwartete Antwort (Stichworte)" htmlFor="q-a">
                <Textarea id="q-a" rows={2} value={f.expected_answer} onChange={(e) => setF({ ...f, expected_answer: e.target.value })} />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={f.expect_no_answer} onChange={(e) => setF({ ...f, expect_no_answer: e.target.checked })} />
                Hier soll der Assistent keine Antwort geben
              </label>
            </FormDialog>
          }
          bodyClassName="p-0"
        >
          <ul className="divide-y">
            {s.questions.map((x) => (
              <li key={x.id} className="flex items-start gap-3 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{x.question}</p>
                  <p className="text-muted-foreground">
                    {x.expect_no_answer ? (
                      <ToneBadge tone="warning">Keine Antwort erwartet</ToneBadge>
                    ) : (
                      <>Quelle: {x.expected_document_title || "–"}</>
                    )}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => remove.mutate(x.id)}>
                  Entfernen
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </QueryView>
  );
}

function Quality() {
  const tab = useTab(["konfigurationen", "testlaeufe", "testsatz"]);
  return (
    <>
      <PageHeader
        title="Qualität"
        description="Antwortqualität wird mit einem festen Testsatz gemessen, bevor Änderungen live gehen."
        meta={
          <ToneBadge tone="ai">
            <FlaskConical className="size-3" aria-hidden /> Regression-Gate aktiv
          </ToneBadge>
        }
      />
      <UrlTabs
        current={tab}
        tabs={[
          { value: "konfigurationen", label: "Konfigurationen" },
          { value: "testlaeufe", label: "Testläufe" },
          { value: "testsatz", label: "Testsatz" },
        ]}
      />
      {tab === "konfigurationen" && <Configs />}
      {tab === "testlaeufe" && <Runs />}
      {tab === "testsatz" && <Questions />}
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Quality />
    </Suspense>
  );
}
