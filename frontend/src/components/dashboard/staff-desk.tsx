"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Marked } from "@/components/app/rich";
import { ErrorState, LoadingState } from "@/components/app/states";
import { DocumentSheet } from "@/components/archive/doc-sheet";
import { slug, type Archive } from "@/components/archive/model";
import { WallSearch } from "@/components/archive/stage";
import { ArchiveWall, WallLegend } from "@/components/archive/wall";
import { Choice, countTicks, Figure, Panel, Trend, useUrlState } from "@/components/viz";
import { api, type S } from "@/lib/api";
import { dayLong, dayShort, number } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { AskLine } from "./ask-line";
import { Blank, Dateline, FilterRow, MarkBars, RANGES, useRangeOptions } from "./parts";

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

/** Übersicht für alle, die fragen: was sie lesen dürfen und welche Dokumente gerade Antworten liefern. */
export function StaffDesk() {
  const me = useSession();
  const { t, locale } = useI18n();
  const ranges = useRangeOptions();
  const [range, setRange] = useUrlState("tage", "30", RANGES);
  const [colParam, setCol] = useUrlState<string>("sammlung", "");
  const [query, setQuery] = useState("");
  const [docId, setDocId] = useState<string | null>(null);
  const days = Number(range);
  const live = { refetchInterval: 60_000, placeholderData: keepPreviousData } as const;
  const archive = useQuery({ queryKey: ["archive", days], queryFn: () => api<Archive>("/dashboard/archive", { query: { days } }), ...live });
  const dash = useQuery({ queryKey: ["dashboard"], queryFn: () => api<S<"Dashboard">>("/dashboard"), ...live });
  const data = archive.data;
  if (archive.isError && !data) return <ErrorState error={archive.error} onRetry={() => archive.refetch()} />;
  if (!data) return <LoadingState rows={9} className="max-w-3xl" />;

  const col = data.collections.find((c) => slug(c.name) === colParam) ?? null;
  const period = t("in {n} Tagen", { n: days });
  const daily = col ? col.daily : data.days.map((_, i) => sum(data.collections.map((c) => c.daily[i]!)));
  const top = data.documents.filter((d) => d.hits > 0 && (!col || d.collection_id === col.id)).sort((a, b) => b.hits - a.hits).slice(0, 8);
  const mine = sum(data.my_questions);
  const pick = (id: string) => {
    const name = slug(data.collections.find((c) => c.id === id)?.name ?? "");
    setCol(name === colParam ? "" : name);
  };
  const d = dash.data;

  return (
    <>
      <Dateline name={me.user.first_name} updatedAt={archive.dataUpdatedAt} busy={archive.isFetching} onRefresh={() => { void archive.refetch(); void dash.refetch(); }} />
      <FilterRow>
        <Choice
          label={t("Sammlung")}
          value={col ? slug(col.name) : ""}
          onChange={setCol}
          options={[{ value: "", label: t("Alle Sammlungen") }, ...data.collections.map((c) => ({ value: slug(c.name), label: c.name }))]}
        />
        <Choice label={t("Zeitraum")} options={ranges} value={range} onChange={setRange} />
      </FilterRow>
      <h1 className="display mt-7 max-w-[17em] text-[clamp(2.25rem,1.3rem+3.4vw,4.25rem)]" aria-live="polite">
        <Marked text={col ? t("[[{n} Dokumente]] in {name}.", { n: col.documents, name: col.name }) : t("Sie lesen [[{n} Dokumente]] in {m} Sammlungen.", { n: data.documents.length, m: data.collections.length })} />
      </h1>
      <AskLine className="mt-8" suggestions={d?.suggestions ?? []} />

      <section aria-label={t("Archiv")} className="mt-12">
        <div className="mb-7 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <WallLegend blocked={false} />
          <WallSearch value={query} onChange={setQuery} />
        </div>
        <ArchiveWall data={data} readable={null} query={query} picked={col?.id} onPickCollection={pick} onPickDocument={setDocId} period={period} />
      </section>

      <section aria-label={t("Kennzahlen")} className="mt-10 grid grid-cols-2 gap-x-8 gap-y-6 border-t-2 border-foreground md:grid-cols-4">
        <Figure label={t("Meine Fragen heute")} value={d?.my_questions_today ?? 0} format={number} href="/assistent" hint={t("von {n} am Tag", { n: d?.daily_limit ?? 0 })} />
        <Figure label={t("Meine Unterhaltungen")} value={d?.my_conversations ?? 0} format={number} href="/assistent" hint={t("im Verlauf")} />
        <Figure label={t("Dokumente für mich")} value={data.documents.length} format={number} href="/suche" hint={t("durchsuchbar")} />
        <Figure label={t("Meine Gruppen")} value={me.groups.length} format={number} href="/profil" hint={me.groups.map((g) => g.name).join(", ")} />
      </section>

      <div className="mt-14 grid gap-x-12 gap-y-14 xl:grid-cols-12">
        <div className="min-w-0 space-y-14 xl:col-span-7">
          <Panel
            title={col ? t("Antworten aus {name}", { name: col.name }) : t("Genutzte Quellen pro Tag")}
            note={t("So oft halfen Dokumente, die Sie lesen dürfen. Gezählt über alle, ohne Namen.")}
            table={{ head: [t("Tag"), t("Antworten")], rows: data.days.map((x, i) => [dayLong(x, locale), daily[i]!]) }}
          >
            {sum(daily) ? (
              <Trend label={t("Genutzte Quellen pro Tag")} x={data.days.map((x) => dayShort(x, locale))} xLong={data.days.map((x) => dayLong(x, locale))} kind="bar" height={260} format={number} ticks={countTicks} busy={archive.isPlaceholderData} series={[{ key: "n", label: t("Antworten"), color: "var(--mark)", edge: "var(--ink)", values: daily }]} />
            ) : (
              <Blank>{t("In diesem Zeitraum wurde keine Quelle genutzt.")}</Blank>
            )}
          </Panel>
          {mine > 0 && (
            <Panel title={t("Meine Fragen pro Tag")} note={t("Nur Sie sehen diese Zahlen.")} table={{ head: [t("Tag"), t("Fragen")], rows: data.days.map((x, i) => [dayLong(x, locale), data.my_questions[i]!]) }}>
              <Trend label={t("Meine Fragen pro Tag")} x={data.days.map((x) => dayShort(x, locale))} xLong={data.days.map((x) => dayLong(x, locale))} kind="bar" height={180} format={number} ticks={countTicks} series={[{ key: "n", label: t("Fragen"), color: "var(--ink)", values: data.my_questions }]} />
            </Panel>
          )}
        </div>
        <Panel className="xl:col-span-5" title={t("Hier stehen die meisten Antworten")} note={t("Je länger der Strich, desto öfter war das Dokument Quelle.")} table={{ head: [t("Dokument"), t("Antworten")], rows: top.map((x) => [x.title, x.hits]) }}>
          {top.length ? <MarkBars onPick={setDocId} rows={top.map((x) => ({ key: x.id, label: x.title, value: x.hits, shown: number(x.hits) }))} /> : <Blank>{t("Noch war kein Dokument Quelle einer Antwort.")}</Blank>}
        </Panel>
      </div>
      <p className="mt-10 text-[15px] text-muted-foreground">
        {t("Fehlt etwas?")} <Link href="/assistent" className="link">{t("Eine Frage stellen")}</Link>
      </p>
      <DocumentSheet data={data} id={docId} days={days} onClose={() => setDocId(null)} />
    </>
  );
}
