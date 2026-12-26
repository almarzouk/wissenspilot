"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type CSSProperties } from "react";
import { Marked } from "@/components/app/rich";
import { ErrorState, LoadingState } from "@/components/app/states";
import { DocumentSheet } from "@/components/archive/doc-sheet";
import type { Archive } from "@/components/archive/model";
import { WallSearch } from "@/components/archive/stage";
import { ArchiveWall, WallLegend } from "@/components/archive/wall";
import { Choice, countTicks, Figure, Panel, Trend, useNow, useUrlState } from "@/components/viz";
import { api, type S } from "@/lib/api";
import { dayLong, dayShort, number, relative } from "@/lib/format";
import { useI18n, type Translate } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { Blank, Dateline, FilterRow, MarkBars, RANGES, useRangeOptions } from "./parts";

type Handover = S<"HandoverOut">;
const EVERY_MINUTE = 60_000;
const MIN = 60_000;
const at = (iso: string) => new Date(iso).getTime();
const berlinDay = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date(iso));
const pageOf = (url: string) => {
  try {
    return new URL(url).pathname.replace(/^\/|\/$/g, "") || "startseite";
  } catch {
    return "unbekannt";
  }
};

function waited(ms: number, t: Translate) {
  const m = Math.max(0, Math.round(ms / MIN));
  if (m < 60) return t("{n} Min.", { n: m });
  if (m < 48 * 60) return t("{n} Std.", { n: Math.round(m / 60) });
  return t("{n} Tage", { n: Math.round(m / 1440) });
}

const STEPS = [3, 5, 10, 30, Infinity];

/** Startseite Kundenservice: Wer wartet, wie lange schon und mit welchen Unterlagen geantwortet werden kann. */
export function SupportDesk() {
  const me = useSession();
  const router = useRouter();
  const { t, locale } = useI18n();
  const ranges = useRangeOptions();
  const [range, setRange] = useUrlState("tage", "30", RANGES);
  const [page, setPage] = useUrlState<string>("seite", "");
  const [query, setQuery] = useState("");
  const [docId, setDocId] = useState<string | null>(null);
  const [col, setCol] = useState<string | null>(null);
  const now = useNow(30_000);
  const days = Number(range);
  const live = { refetchInterval: EVERY_MINUTE, placeholderData: keepPreviousData } as const;
  const active = useQuery({ queryKey: ["inbox", "active"], queryFn: () => api<Handover[]>("/inbox", { query: { status: "active" } }), ...live });
  const closed = useQuery({ queryKey: ["inbox", "closed"], queryFn: () => api<Handover[]>("/inbox", { query: { status: "closed" } }), ...live });
  const archive = useQuery({ queryKey: ["archive", days], queryFn: () => api<Archive>("/dashboard/archive", { query: { days } }), ...live });

  const span = archive.data?.days;
  const all = useMemo(() => [...(active.data ?? []), ...(closed.data ?? [])], [active.data, closed.data]);
  const pages = useMemo(() => [...new Set(all.map((h) => pageOf(h.page_url)))].sort(), [all]);

  if (active.isError) return <ErrorState error={active.error} onRetry={() => active.refetch()} />;
  if (!active.data || !closed.data || !archive.data || !span || now === null) return <LoadingState rows={9} className="max-w-3xl" />;

  const chosen = pages.includes(page) ? page : "";
  const fits = (h: Handover) => !chosen || pageOf(h.page_url) === chosen;
  const queue = active.data.filter(fits).sort((a, b) => at(a.created_at) - at(b.created_at));
  const open = queue.filter((h) => h.status === "open");
  const recent = all.filter((h) => fits(h) && berlinDay(h.created_at) >= span[0]!);
  const perDay = span.map((d) => recent.filter((h) => berlinDay(h.created_at) === d).length);
  const taken = recent.filter((h) => h.claimed_at).map((h) => (at(h.claimed_at!) - at(h.created_at)) / MIN).sort((a, b) => a - b);
  const median = taken.length ? taken[Math.floor(taken.length / 2)]! : null;
  const buckets = STEPS.map((max, i) => taken.filter((m) => m <= max && m > (STEPS[i - 1] ?? -1)).length);
  const bucketLabel = [t("bis 3 Min."), t("bis 5 Min."), t("bis 10 Min."), t("bis 30 Min."), t("länger")];
  const inRange = all.filter((h) => berlinDay(h.created_at) >= span[0]!);
  const oldest = queue[0];
  const pageLabel = (p: string) => p.charAt(0).toUpperCase() + p.slice(1);

  return (
    <>
      <Dateline name={me.user.first_name} updatedAt={active.dataUpdatedAt} busy={active.isFetching} onRefresh={() => { void active.refetch(); void closed.refetch(); void archive.refetch(); }} />
      <FilterRow>
        <Choice label={t("Seite der Website")} value={chosen} onChange={setPage} options={[{ value: "", label: t("Alle Seiten") }, ...pages.map((p) => ({ value: p, label: pageLabel(p) }))]} />
        <Choice label={t("Zeitraum")} options={ranges} value={range} onChange={setRange} />
      </FilterRow>
      <h1 className="display mt-7 max-w-[17em] text-[clamp(2.25rem,1.3rem+3.4vw,4.25rem)]" aria-live="polite">
        <Marked
          text={
            open.length === 0
              ? t("Gerade wartet [[niemand]] auf eine Antwort.")
              : open.length === 1
                ? t("[[Eine Anfrage]] wartet auf eine Antwort.")
                : t("[[{n} Anfragen]] warten auf eine Antwort.", { n: open.length })
          }
        />
      </h1>

      <Queue rows={queue} now={now} onOpen={(id) => router.push(`/uebergaben?id=${id}`)} />
      {oldest ? (
        <p className="mt-5 text-[15px] text-muted-foreground">
          {t("Der Strich beginnt, als die Frage kam. Schraffiert heißt: Jemand kümmert sich.")}{" "}
          <Link href="/uebergaben" className="link">{t("Alle Übergaben öffnen")}</Link>
        </p>
      ) : (
        <p className="mt-5 text-[17px] text-muted-foreground">
          {closed.data[0] ? t("Zuletzt gelöst {when}: „{topic}“", { when: relative(closed.data[0].closed_at ?? closed.data[0].created_at, locale), topic: closed.data[0].topic }) : t("Neue Anfragen aus dem Website-Chat erscheinen hier von selbst.")}
        </p>
      )}

      <section aria-label={t("Kennzahlen")} className="mt-14 grid grid-cols-2 gap-x-8 gap-y-6 border-t-2 border-foreground md:grid-cols-4">
        <Figure label={t("Offen")} value={open.length} format={number} href="/uebergaben" hint={open[0] ? t("älteste seit {n}", { n: waited(now - at(open[0].created_at), t) }) : t("alles beantwortet")} />
        <Figure label={t("In Bearbeitung")} value={queue.length - open.length} format={number} href="/uebergaben" hint={t("jemand ist im Chat")} />
        <Figure label={t("Abgeschlossen")} value={recent.filter((h) => h.status === "closed").length} format={number} href="/uebergaben?status=closed" hint={t("in {n} Tagen", { n: days })} />
        <Figure label={t("Bis zur Übernahme")} value={median ?? 0} format={(v) => (median === null ? "–" : t("{n} Min.", { n: Math.round(v) }))} href="/uebergaben?status=closed" hint={t("mittlerer Wert")} />
      </section>

      <div className="mt-14 grid gap-x-12 gap-y-14 xl:grid-cols-12">
        <Panel className="xl:col-span-7" title={t("Anfragen pro Tag")} note={t("Gespräche, die der Website-Chat an Menschen übergeben hat.")} table={{ head: [t("Tag"), t("Anfragen")], rows: span.map((d, i) => [dayLong(d, locale), perDay[i]!]) }}>
          {recent.length ? (
            <Trend label={t("Anfragen pro Tag")} x={span.map((d) => dayShort(d, locale))} xLong={span.map((d) => dayLong(d, locale))} kind="bar" height={240} format={number} ticks={countTicks} busy={archive.isPlaceholderData} series={[{ key: "n", label: t("Anfragen"), color: "var(--mark)", edge: "var(--ink)", values: perDay }]} />
          ) : (
            <Blank>{t("In diesem Zeitraum kam keine Anfrage.")}</Blank>
          )}
        </Panel>
        <Panel className="xl:col-span-5" title={t("Wie schnell jemand übernimmt")} note={t("Zeit zwischen Frage und erster Person im Chat.")} table={{ head: [t("Wartezeit"), t("Anfragen")], rows: bucketLabel.map((l, i) => [l, buckets[i]!]) }}>
          {taken.length ? (
            <Trend label={t("Wie schnell jemand übernimmt")} x={bucketLabel} kind="bar" height={240} format={number} ticks={countTicks} series={[{ key: "n", label: t("Anfragen"), color: "var(--ink)", values: buckets }]} />
          ) : (
            <Blank>{t("Noch keine übernommene Anfrage.")}</Blank>
          )}
        </Panel>
        <Panel className="xl:col-span-5" title={t("Wo die Fragen entstehen")} note={t("Ein Klick filtert die ganze Seite.")} table={{ head: [t("Seite der Website"), t("Anfragen")], rows: pages.map((p) => [pageLabel(p), inRange.filter((h) => pageOf(h.page_url) === p).length]) }}>
          <MarkBars
            picked={chosen || null}
            onPick={(p) => setPage(p === chosen ? "" : p)}
            rows={pages.map((p) => ({ key: p, label: pageLabel(p), value: inRange.filter((h) => pageOf(h.page_url) === p).length })).sort((a, b) => b.value - a.value).map((r) => ({ ...r, shown: number(r.value) }))}
          />
        </Panel>
        <Panel className="xl:col-span-7" title={t("Zuletzt gelöst")} note={t("Wiederkehrende Fragen lohnen einen Artikel, dann antwortet der Chat selbst.")} aside={<Link href="/artikel" className="vz-swap">{t("Zu den Artikeln")}</Link>}>
          <ul className="divide-y">
            {closed.data.filter(fits).slice(0, 6).map((h) => (
              <li key={h.id}>
                <Link href={`/uebergaben?status=closed&id=${h.id}`} className="group flex items-baseline justify-between gap-4 py-[11px] text-[16px]">
                  <span className="swipe">{h.topic}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{relative(h.closed_at ?? h.created_at, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <section className="mt-16 border-t-2 border-foreground pt-4" aria-labelledby="own-archive">
        <h2 id="own-archive" className="display max-w-[20em] text-[clamp(1.75rem,1.2rem+1.6vw,2.75rem)]">
          {t("Mit diesen {n} Dokumenten können Sie antworten", { n: archive.data.documents.length })}
        </h2>
        <div className="mt-6 mb-7 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <WallLegend blocked={false} />
          <WallSearch value={query} onChange={setQuery} />
        </div>
        <ArchiveWall data={archive.data} readable={null} query={query} picked={col} onPickCollection={(id) => setCol(id === col ? null : id)} onPickDocument={setDocId} period={t("in {n} Tagen", { n: days })} />
      </section>
      <DocumentSheet data={archive.data} id={docId} days={days} onClose={() => setDocId(null)} />
    </>
  );
}

/** Wartende Anfragen auf einer Zeitachse bis jetzt: Der Text der Frage liegt auf seinem eigenen Strich. */
function Queue({ rows, now, onOpen }: { rows: Handover[]; now: number; onOpen: (id: string) => void }) {
  const { t, locale } = useI18n();
  if (!rows.length) return null;
  const longest = Math.max(2 * 3600_000, now - at(rows[0]!.created_at));
  const step = [1, 2, 4, 6, 12, 24, 48, 96, 168].map((h) => h * 3600_000).find((s) => longest / s <= 5) ?? longest / 4;
  const total = longest * 1.02;
  const ticks = Array.from({ length: Math.floor(longest / step) }, (_, i) => (i + 1) * step);
  const left = (ms: number) => `${Math.max(0, (1 - ms / total) * 100)}%`;
  return (
    <section aria-label={t("Wartende Anfragen")} className="queue mt-9">
      <div className="queue-axis" aria-hidden>
        {ticks.map((ms) => (
          <span key={ms} style={{ left: left(ms) }}>{t("vor {n}", { n: waited(ms, t) })}</span>
        ))}
        <b>{t("jetzt")}</b>
      </div>
      <ul>
        {rows.map((h, i) => {
          const start = now - at(h.created_at);
          const claimed = h.claimed_at ? now - at(h.claimed_at) : null;
          const width = (start / total) * 100; // auf einem kurzen Strich hat die Wartezeit keinen Platz und steht davor
          return (
            <li key={h.id}>
              <button type="button" onClick={() => onOpen(h.id)}>
                <i className="queue-wait" style={{ left: left(start), right: claimed !== null ? `${(claimed / total) * 100}%` : 0, animationDelay: `${i * 120}ms` }} aria-hidden />
                {claimed !== null && <i className="queue-busy" style={{ left: left(claimed) }} aria-hidden />}
                <span>
                  <strong>{h.topic}</strong>
                  <small>
                    {h.status === "claimed" ? t("{name} kümmert sich", { name: h.claimed_by_name || t("Jemand") }) : t("wartet")} · {h.contact_name || h.visitor_label} · {new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }).format(new Date(h.created_at))}
                  </small>
                </span>
                <em className={cn(width < 14 && "beside", width < 26 && "beside-phone")} style={{ "--w": `${width}%` } as CSSProperties}>{waited(start, t)}</em>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
