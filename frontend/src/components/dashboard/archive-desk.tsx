"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DocumentSheet, QuestionLines } from "@/components/archive/doc-sheet";
import { EVERYTHING, readableFor, slug, type Archive } from "@/components/archive/model";
import { ArchiveHeadline, LensChoice, WallSearch } from "@/components/archive/stage";
import { ArchiveWall, WallLegend } from "@/components/archive/wall";
import { ErrorState, LoadingState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Choice, countTicks, Figure, Heat, Panel, Sheet, Split, Trend, useUrlState } from "@/components/viz";
import { api, type S } from "@/lib/api";
import { cents, dayLong, dayShort, money, number, percent } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useCan, useSession } from "@/lib/session";
import { Blank, Dateline, FilterRow, MarkBars, RANGES, useRangeOptions } from "./parts";

const EVERY_MINUTE = 60_000;
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

/** Zeigt anfangs die Gruppe, bei der Lesbares und Gesperrtes am besten zu sehen sind. */
function firstLens(data: Archive) {
  const share = (lens: string) => (readableFor(data, lens)?.size ?? 0) / Math.max(1, data.documents.length);
  const ranked = data.groups.filter((g) => !g.everyone).map((g) => slug(g.name)).sort((a, b) => Math.abs(share(a) - 0.8) - Math.abs(share(b) - 0.8));
  return ranked[0] ?? EVERYTHING;
}

/** Startseite für Administration und Redaktion: das Archiv, wer es lesen darf und was es beantwortet. */
export function ArchiveDesk() {
  const me = useSession();
  const can = useCan();
  const { t, locale } = useI18n();
  const ranges = useRangeOptions();
  const [range, setRange] = useUrlState("tage", "30", RANGES);
  const [lensParam, setLens] = useUrlState<string>("gruppe", "");
  const [colParam, setCol] = useUrlState<string>("sammlung", "");
  const [query, setQuery] = useState("");
  const [docId, setDocId] = useState<string | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [gap, setGap] = useState<string | null>(null);
  const days = Number(range);
  const admin = can("analytics");

  const live = { refetchInterval: EVERY_MINUTE, placeholderData: keepPreviousData } as const;
  const archive = useQuery({ queryKey: ["archive", days], queryFn: () => api<Archive>("/dashboard/archive", { query: { days } }), ...live });
  const dash = useQuery({ queryKey: ["dashboard"], queryFn: () => api<S<"Dashboard">>("/dashboard"), ...live });
  const unanswered = useQuery({ queryKey: ["an-unanswered", days], queryFn: () => api<S<"TopQuestion">[]>("/analytics/unanswered", { query: { days } }), enabled: admin, ...live });
  const usage = useQuery({ queryKey: ["usage-summary"], queryFn: () => api<S<"UsageSummary">>("/usage/summary"), enabled: admin, ...live });
  const sets = useQuery({ queryKey: ["eval-sets"], queryFn: () => api<S<"EvalSetOut">[]>("/eval-sets"), enabled: can("quality") });
  const configs = useQuery({ queryKey: ["configs"], queryFn: () => api<S<"ConfigOut">[]>("/configs"), enabled: can("quality") });
  const dayIso = day !== null ? archive.data?.days[day] : undefined;
  const dayLog = useQuery({
    queryKey: ["archive", "day", dayIso],
    queryFn: () => api<S<"LoggedQuestion">[]>("/analytics/questions", { query: { day: dayIso! } }),
    enabled: !!dayIso && admin,
  });

  const data = archive.data;
  const known = useMemo(() => new Set([EVERYTHING, "website", ...(data?.groups.map((g) => slug(g.name)) ?? [])]), [data]);
  const lens = data ? (known.has(lensParam) ? lensParam : firstLens(data)) : EVERYTHING;
  const readable = useMemo(() => (data ? readableFor(data, lens) : null), [data, lens]);

  if (archive.isError && !data) return <ErrorState error={archive.error} onRetry={() => archive.refetch()} />;
  if (!data) return <LoadingState rows={9} className="max-w-3xl" />;

  const col = data.collections.find((c) => slug(c.name) === colParam) ?? null;
  const x = data.days.map((d) => dayShort(d, locale));
  const xLong = data.days.map((d) => dayLong(d, locale));
  const period = t("in {n} Tagen", { n: days });
  const asked = sum(data.questions ?? []);
  const answered = sum(data.answered ?? []);
  const unused = data.documents.filter((d) => d.hits === 0).length;
  const top = data.documents.filter((d) => d.hits > 0 && (!col || d.collection_id === col.id)).sort((a, b) => b.hits - a.hits).slice(0, 8);
  const nothing = data.collections.every((c) => c.hits === 0) && !asked;
  const d = dash.data;
  const channels = Object.entries(data.channels ?? {}).map(([key, v]) => ({
    key,
    value: sum(v),
    label: key === "widget" ? t("Website-Chat") : key === "api" ? t("Schnittstelle") : t("Assistent"),
    color: key === "widget" ? "var(--viz-3)" : key === "api" ? "var(--viz-4)" : "var(--viz-2)",
  }));
  const hours = data.hours ?? [];
  const from = Math.min(8, ...hours.map((h) => h.hour));
  const to = Math.max(17, ...hours.map((h) => h.hour));
  const cols = Array.from({ length: to - from + 1 }, (_, i) => ({ key: String(from + i), label: String(from + i) }));
  const weekdays = Array.from({ length: 7 }, (_, i) => ({
    key: String(i + 1),
    label: new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 5, 1 + i, 12))),
  }));
  const open = unanswered.data?.find((q) => q.question === gap);
  const pickCollection = (id: string) => {
    const name = slug(data.collections.find((c) => c.id === id)?.name ?? "");
    setCol(name === colParam ? "" : name);
  };

  return (
    <>
      <Dateline name={me.user.first_name} updatedAt={archive.dataUpdatedAt} busy={archive.isFetching} onRefresh={() => { void archive.refetch(); void dash.refetch(); }} />
      <FilterRow>
        <LensChoice data={data} lens={lens} onLens={setLens} />
        <Choice label={t("Zeitraum")} options={ranges} value={range} onChange={setRange} />
      </FilterRow>
      <ArchiveHeadline data={data} readable={readable} lens={lens} className="mt-7 max-w-[17em]" />

      <section aria-label={t("Archiv")} className="mt-9">
        <div className="mb-7 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <WallLegend blocked={!!readable} />
          <WallSearch value={query} onChange={setQuery} />
        </div>
        <ArchiveWall data={data} readable={readable} query={query} picked={col?.id} onPickCollection={pickCollection} onPickDocument={setDocId} period={period} />
        <p className="mt-3 text-[15px] text-muted-foreground">
          {unused === data.documents.length
            ? t("Noch wurde keine Frage aus diesem Archiv beantwortet.")
            : t("{n} Dokumente waren {period} nie Quelle einer Antwort.", { n: unused, period })}{" "}
          <Link href="/sammlungen" className="link">
            {t("Rechte je Sammlung ansehen")}
          </Link>
        </p>
      </section>

      <section aria-label={t("Kennzahlen")} className="mt-14 grid grid-cols-2 gap-x-8 gap-y-6 border-t-2 border-foreground sm:grid-cols-3 xl:grid-cols-5">
        {admin ? (
          <>
            <Figure label={t("Fragen")} value={asked} format={number} href={`/analysen?tage=${range}`} hint={t("aus Assistent und Website")} />
            <Figure label={t("Beantwortet")} value={asked ? answered / asked : 0} format={(v) => (asked ? percent(v, 0, locale) : "–")} href={`/analysen?tage=${range}`} hint={t("{n} ohne Antwort", { n: asked - answered })} />
            <Figure label={t("Offene Übergaben")} value={d?.open_handovers ?? 0} format={number} href="/uebergaben" hint={t("aus dem Website-Chat")} />
            <Figure label={t("Trefferquote im Test")} value={d?.last_eval_hit_rate ?? 0} format={(v) => (d?.last_eval_hit_rate == null ? "–" : percent(v, 0, locale))} href="/qualitaet" hint={d?.config_version && d.last_eval_hit_rate != null ? t("Konfiguration {n}", { n: d.config_version }) : t("noch kein Test")} />
            <Figure label={t("Monatsbudget")} value={(d?.budget_percent ?? 0) / 100} format={(v) => percent(v, v > 0 && v < 0.01 ? 2 : 0, locale)} href="/kosten" tone={(d?.budget_percent ?? 0) >= 100 ? "bad" : "plain"} hint={(d?.budget_percent ?? 0) >= 100 ? t("aufgebraucht, Fragen gesperrt") : t("bisher verbraucht")} />
          </>
        ) : (
          <>
            <Figure label={t("Dokumente")} value={data.documents.length} format={number} href="/dokumente" hint={t("in {n} Sammlungen", { n: data.collections.length })} />
            <Figure label={t("Bereit")} value={data.documents.filter((x) => x.status === "ready").length} format={number} href="/dokumente?status=ready" hint={t("durchsuchbar")} />
            <Figure label={t("Fehlgeschlagen")} value={d?.failed_documents ?? 0} format={number} href="/dokumente?status=failed" tone={d?.failed_documents ? "bad" : "plain"} hint={d?.failed_documents ? t("bitte prüfen") : t("alles gelesen")} />
            <Figure label={t("Nie Quelle")} value={unused} format={number} href="/dokumente" hint={period} />
            <Figure label={t("Trefferquote im Test")} value={d?.last_eval_hit_rate ?? 0} format={(v) => (d?.last_eval_hit_rate == null ? "–" : percent(v, 0, locale))} href="/qualitaet" hint={d?.config_version && d.last_eval_hit_rate != null ? t("Konfiguration {n}", { n: d.config_version }) : t("noch kein Test")} />
          </>
        )}
      </section>

      <div className="mt-14 grid gap-x-12 gap-y-14 xl:grid-cols-12">
        <Panel
          className="xl:col-span-8"
          title={col ? t("Antworten aus {name}", { name: col.name }) : admin ? t("Fragen pro Tag") : t("Genutzte Quellen pro Tag")}
          note={col ? t("Fragen, die in dieser Sammlung ihre Quelle fanden.") : admin ? t("Ein Klick zeigt die Fragen des Tages, ohne Namen.") : t("Antworten, die sich auf ein Dokument stützen.")}
          aside={col && <button type="button" className="vz-swap" onClick={() => setCol("")}>{t("Alle Sammlungen")}</button>}
          table={{
            head: admin && !col ? [t("Tag"), t("Fragen"), t("Beantwortet")] : [t("Tag"), t("Antworten")],
            rows: data.days.map((_, i) => (admin && !col ? [xLong[i]!, data.questions![i]!, data.answered![i]!] : [xLong[i]!, col ? col.daily[i]! : sum(data.collections.map((c) => c.daily[i]!))])),
          }}
        >
          {(admin && !col ? asked : sum(data.collections.flatMap((c) => (!col || c.id === col.id ? c.daily : [])))) === 0 ? (
            <Blank>{t("In diesem Zeitraum wurde noch nichts gefragt. Sobald jemand den Assistenten nutzt, wächst hier das Bild.")}</Blank>
          ) : (
            <Trend
              label={t("Fragen pro Tag")}
              x={x}
              xLong={xLong}
              kind="stacked"
              height={280}
              format={number}
              ticks={countTicks}
              busy={archive.isPlaceholderData}
              totalLabel={admin && !col ? t("zusammen") : undefined}
              onPick={admin ? setDay : undefined}
              series={
                admin && !col
                  ? [
                      { key: "yes", label: t("beantwortet"), color: "var(--mark)", edge: "var(--ink)", values: data.answered! },
                      { key: "no", label: t("ohne Antwort"), color: "var(--ink)", values: data.questions!.map((q, i) => q - data.answered![i]!) },
                    ]
                  : [{ key: "yes", label: t("Antworten"), color: "var(--mark)", edge: "var(--ink)", values: col ? col.daily : data.days.map((_, i) => sum(data.collections.map((c) => c.daily[i]!))) }]
              }
            />
          )}
        </Panel>

        {admin ? (
          <Panel className="xl:col-span-4" title={t("Ohne Antwort geblieben")} note={t("Hier fehlt ein Dokument oder eine Freigabe.")}>
            {unanswered.data?.length ? (
              <ul className="divide-y">
                {unanswered.data.slice(0, 7).map((q) => (
                  <li key={q.question}>
                    <button type="button" onClick={() => setGap(q.question)} className="group flex w-full items-baseline justify-between gap-4 py-[11px] text-left text-[16px] leading-snug">
                      <span className="wavy group-hover:decoration-2">{q.question}</span>
                      <b className="font-medium tabular">{q.count}</b>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Blank>{asked ? t("Jede Frage bekam eine Antwort.") : t("Keine offenen Fragen.")}</Blank>
            )}
          </Panel>
        ) : (
          <QualityPanel sets={sets.data} configs={configs.data} />
        )}

        {!nothing && (
          <>
        <Panel
          className="xl:col-span-7"
          title={t("Meistgenutzte Dokumente")}
          note={t("Je länger der Strich, desto öfter war das Dokument Quelle.")}
          table={{ head: [t("Dokument"), t("Antworten")], rows: top.map((x) => [x.title, x.hits]) }}
        >
          {top.length ? (
            <MarkBars onPick={setDocId} rows={top.map((x) => ({ key: x.id, label: x.title, value: x.hits, shown: number(x.hits) }))} />
          ) : (
            <Blank>{t("Noch war kein Dokument Quelle einer Antwort.")}</Blank>
          )}
        </Panel>

        <div className="space-y-14 xl:col-span-5">
          <Panel
            title={t("Woher die Antworten kommen")}
            note={t("Ein Klick filtert das Archiv und die Auswertungen.")}
            table={{ head: [t("Sammlung"), t("Antworten")], rows: data.collections.map((c) => [c.name, c.hits]) }}
          >
            <MarkBars
              picked={col?.id}
              onPick={pickCollection}
              rows={[...data.collections].sort((a, b) => b.hits - a.hits).map((c) => ({ key: c.id, label: c.name, value: c.hits, shown: number(c.hits) }))}
            />
          </Panel>
        </div>
          </>
        )}

        {admin && !nothing && (
          <>
            <Panel
              className="xl:col-span-7"
              title={t("Wann gefragt wird")}
              note={t("Wochentag und Uhrzeit, je dunkler desto mehr Fragen.")}
              table={{ head: [t("Tag"), ...cols.map((c) => c.label)], rows: weekdays.map((w) => [w.label, ...cols.map((c) => hours.find((h) => h.weekday === Number(w.key) && h.hour === Number(c.key))?.questions ?? 0)]) }}
            >
              {hours.length ? (
                <Heat
                  label={t("Wann gefragt wird")}
                  rows={weekdays}
                  cols={cols}
                  values={weekdays.map((w) => cols.map((c) => hours.find((h) => h.weekday === Number(w.key) && h.hour === Number(c.key))?.questions ?? 0))}
                  format={(v) => (v === 1 ? t("1 Frage") : t("{n} Fragen", { n: v }))}
                  low={t("wenig")}
                  high={t("viel")}
                />
              ) : (
                <Blank>{t("Noch keine Fragen in diesem Zeitraum.")}</Blank>
              )}
            </Panel>
            <div className="space-y-14 xl:col-span-5">
              <Panel title={t("Wo gefragt wird")} table={{ head: [t("Weg"), t("Fragen")], rows: channels.map((c) => [c.label, c.value]) }}>
                {channels.length ? <Split label={t("Wo gefragt wird")} parts={channels} format={number} /> : <Blank>{t("Noch keine Fragen in diesem Zeitraum.")}</Blank>}
              </Panel>
              {usage.data && <BudgetPanel u={usage.data} />}
            </div>
          </>
        )}
        {admin && nothing && usage.data && (
          <div className="xl:col-span-5">
            <BudgetPanel u={usage.data} />
          </div>
        )}
      </div>

      <DocumentSheet data={data} id={docId} days={days} onClose={() => setDocId(null)} />
      <Sheet open={day !== null} onClose={() => setDay(null)} close={t("Schließen")} title={day !== null ? xLong[day]! : ""} note={day !== null && data.questions ? t("{n} Fragen, {m} beantwortet", { n: data.questions[day]!, m: data.answered![day]! }) : undefined}>
        {dayLog.isPending ? <LoadingState rows={5} /> : dayLog.data?.length ? <QuestionLines rows={dayLog.data} /> : <Blank>{t("An diesem Tag wurde nichts gefragt.")}</Blank>}
      </Sheet>
      <Sheet
        open={!!open}
        onClose={() => setGap(null)}
        close={t("Schließen")}
        title={open?.question ?? ""}
        note={open ? t("{n}-mal ohne Antwort, {period}", { n: open.count, period }) : undefined}
        footer={
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/artikel">{t("Artikel schreiben")}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/suche?q=${encodeURIComponent(open?.question ?? "")}`}>{t("Archiv durchsuchen")}</Link>
            </Button>
          </div>
        }
      >
        <div className="space-y-4 pt-3 text-[17px] leading-relaxed">
          <p>{t("Zwei Gründe sind möglich: Das Archiv enthält nichts dazu, oder die Person durfte das passende Dokument nicht lesen.")}</p>
          <p>{t("Die Suche zeigt, ob es eine Stelle gibt. Wenn nicht, schließt ein kurzer Artikel die Lücke.")}</p>
        </div>
      </Sheet>
    </>
  );
}

/** Budget des Monats als Strich, mit der Warnschwelle als Tintenlinie */
function BudgetPanel({ u }: { u: S<"UsageSummary"> }) {
  const { t, locale } = useI18n();
  const pct = u.month_percent;
  return (
    <Panel title={t("Monatsbudget")} aside={<Link href="/kosten" className="vz-swap">{t("Kosten ansehen")}</Link>}>
      <p className="text-[17px]">
        <b className="text-3xl font-medium tracking-[-0.04em]">{cents(u.month_cost_cents, locale)}</b> {t("von {n}", { n: money(u.monthly_limit_cents, locale) })}
      </p>
      <div className="relative mt-4 mb-7 h-6 bg-muted" role="img" aria-label={t("{n} Prozent verbraucht, Warnung ab {m} Prozent", { n: Math.round(pct), m: u.alert_threshold })}>
        <i className="absolute inset-y-0 left-0 border-r-2 border-foreground transition-[width] duration-500" style={{ width: `${Math.min(100, Math.max(0.6, pct))}%`, background: pct >= 100 ? "var(--ink)" : "var(--mark)" }} />
        <i className="absolute -top-1 -bottom-1 w-0.5 bg-destructive" style={{ left: `${u.alert_threshold}%` }} />
        <span className="absolute top-full mt-1.5 -translate-x-1/2 text-[13px] whitespace-nowrap text-muted-foreground" style={{ left: `${u.alert_threshold}%` }}>
          {t("Warnung ab {n} %", { n: u.alert_threshold })}
        </span>
      </div>
    </Panel>
  );
}

/** Qualitätstest: jede Konfiguration als Strich, die Grenze entscheidet über Freigabe oder Ablehnung */
function QualityPanel({ sets, configs }: { sets?: S<"EvalSetOut">[]; configs?: S<"ConfigOut">[] }) {
  const { t, locale } = useI18n();
  const set = sets?.[0];
  const active = configs?.find((c) => c.status === "active");
  const tested = configs?.filter((c) => c.hit_rate != null) ?? [];
  const floor = active?.hit_rate != null && set ? active.hit_rate - set.max_regression : null;
  return (
    <Panel className="xl:col-span-4" title={t("Qualitätstest")} note={t("Anteil der Testfragen, bei denen die richtige Quelle gefunden wurde.")} aside={<Link href="/qualitaet" className="vz-swap">{t("Öffnen")}</Link>}>
      {tested.length ? (
        <div className="relative space-y-5 pt-1">
          {tested.map((c) => (
            <div key={c.version}>
              <p className="mb-1.5 flex justify-between text-[16px]">
                <span>
                  {t("Konfiguration {n}", { n: c.version })} <span className="text-muted-foreground">{c.status === "active" ? t("aktiv") : c.status === "rejected" ? t("abgelehnt") : ""}</span>
                </span>
                <b className="font-medium tabular">{percent(c.hit_rate!, 0, locale)}</b>
              </p>
              <div className="relative h-6 bg-muted">
                <i className="absolute inset-y-0 left-0 border-r-2 border-foreground" style={{ width: `${c.hit_rate! * 100}%`, background: c.status === "rejected" ? "var(--ink)" : "var(--mark)" }} />
                {floor !== null && <i className="absolute -top-1 -bottom-1 w-0.5 bg-destructive" style={{ left: `${floor * 100}%` }} />}
              </div>
            </div>
          ))}
          {floor !== null && <p className="text-[15px] text-muted-foreground">{t("Unter {n} bleibt die alte Konfiguration aktiv (rote Linie).", { n: percent(floor, 0, locale) })}</p>}
        </div>
      ) : (
        <Blank>{t("Noch kein Test gelaufen.")}</Blank>
      )}
    </Panel>
  );
}
