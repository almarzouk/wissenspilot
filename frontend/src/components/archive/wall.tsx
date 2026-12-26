"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { groupsFor, usage, type WallData } from "./model";

type Doc = WallData["documents"][number];

/** Hält Kürzel wie „BM-400“, „IT-Sicherheit“ und „FAQ: Titel“ beim Umbruch zusammen */
const TOGETHER = /(FAQ: \S+|\S*[\p{Lu}\d]-\S+)/gu;
const together = (text: string) => text.split(TOGETHER).map((s, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{s}</span> : s));

/** Fundbuchstaben fett, wie beim Suchen im gedruckten Text */
function Title({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) return <>{together(text)}</>;
  return (
    <>
      {together(text.slice(0, at))}
      <b className="font-bold underline decoration-2 underline-offset-2">{together(text.slice(at, at + query.length))}</b>
      {together(text.slice(at + query.length))}
    </>
  );
}

/**
 * Das Archiv als Text: Jeder Titel ist ein Dokument. Lesbares ist gelb angestrichen, Gesperrtes geschwärzt,
 * und je öfter ein Dokument Quelle einer Antwort war, desto dicker ist es unterstrichen.
 */
export function ArchiveWall({
  data,
  readable,
  query = "",
  picked,
  onPickCollection,
  onPickDocument,
  period,
  className,
}: {
  data: WallData;
  readable: Set<string> | null;
  query?: string;
  picked?: string | null;
  onPickCollection?: (id: string) => void;
  onPickDocument?: (id: string) => void;
  /** Zeitraum für den Hinweis, zum Beispiel „in 30 Tagen“ */
  period?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ doc: Doc; x: number; y: number; left: boolean } | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [whole, setWhole] = useState(false); // auf dem Telefon zeigt das Archiv erst nur den Anfang
  const needle = query.trim().toLowerCase();
  const order = useMemo(() => {
    const by = new Map<string, Doc[]>(data.collections.map((c) => [c.id, []]));
    for (const d of data.documents) by.get(d.collection_id)?.push(d);
    return data.collections.map((c) => ({ col: c, docs: by.get(c.id) ?? [] })).filter((x) => x.docs.length > 0);
  }, [data]);
  const flat = useMemo(() => order.flatMap((o) => o.docs), [order]);

  const show = (doc: Doc, el: HTMLElement) => {
    const host = box.current?.getBoundingClientRect();
    const rects = el.getClientRects();
    const r = rects[0];
    if (!host || !r) return;
    const left = r.left - host.left > host.width / 2;
    setTip({ doc, x: left ? r.right - host.left : r.left - host.left, y: rects[rects.length - 1]!.bottom - host.top, left });
  };
  const move = (e: KeyboardEvent<HTMLElement>, i: number) => {
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: flat.length - 1 }[e.key];
    if (to !== undefined && flat[to]) {
      e.preventDefault();
      const id = flat[to]!.id;
      setCursor(id);
      box.current?.querySelector<HTMLElement>(`[data-doc="${id}"]`)?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onPickDocument?.(flat[i]!.id);
    } else if (e.key === "Escape") setTip(null);
  };

  let i = -1;
  return (
    <div ref={box} className={cn("wall", !whole && flat.length > 24 && "wall-fold", className)} onPointerLeave={() => setTip(null)}>
      <div className="wall-text" onKeyDown={() => setWhole(true)}>
        {order.map(({ col, docs }) => {
          const open = readable ? docs.filter((d) => readable.has(d.id)).length : docs.length;
          const quiet = !!picked && picked !== col.id;
          const count = readable && open < docs.length ? t("{n} von {m}", { n: open, m: docs.length }) : String(docs.length);
          return (
            <section key={col.id} aria-label={col.name} className={cn(docs.length < 13 && "md:break-inside-avoid")}>
              <h3>
                {onPickCollection ? (
                  <button type="button" aria-pressed={picked === col.id} onClick={() => onPickCollection(col.id)}>
                    {col.name} <small>{count}</small>
                  </button>
                ) : (
                  <span>
                    {col.name} <small>{count}</small>
                  </span>
                )}
              </h3>
              <p>
                {docs.map((d) => {
                  i += 1;
                  const at = i;
                  const on = !readable || readable.has(d.id);
                  const hit = !needle || d.title.toLowerCase().includes(needle);
                  return (
                    <span key={d.id}>
                      <span
                        role="button"
                        data-doc={d.id}
                        tabIndex={(cursor ?? flat[0]?.id) === d.id ? 0 : -1}
                        className={cn("doc", on ? "on" : "off", on && (quiet || !hit) && "quiet", on && !quiet && hit && `use-${usage(d.hits)}`)}
                        style={{ transitionDelay: `${Math.min(at * 5, 700)}ms` }}
                        onPointerEnter={(e) => e.pointerType === "mouse" && show(d, e.currentTarget)}
                        onFocus={(e) => show(d, e.currentTarget)}
                        onBlur={() => setTip(null)}
                        onKeyDown={(e) => move(e, at)}
                        onClick={() => {
                          setCursor(d.id);
                          onPickDocument?.(d.id);
                        }}
                      >
                        <Title text={d.title} query={on ? needle : ""} />
                        {!on && <span className="sr-only"> ({t("gesperrt")})</span>}
                      </span>{" "}
                    </span>
                  );
                })}
              </p>
            </section>
          );
        })}
      </div>
      {!whole && flat.length > 24 && (
        <button type="button" className="wall-more" onClick={() => setWhole(true)}>
          {t("Alle {n} Titel zeigen", { n: flat.length })}
        </button>
      )}
      {tip && <Tip data={data} doc={tip.doc} blocked={!!readable && !readable.has(tip.doc.id)} period={period} style={tip.left ? { right: `calc(100% - ${tip.x}px)`, top: tip.y + 6 } : { left: tip.x, top: tip.y + 6 }} />}
    </div>
  );
}

function Tip({ data, doc, blocked, period, style }: { data: WallData; doc: Doc; blocked: boolean; period?: string; style: React.CSSProperties }) {
  const { t } = useI18n();
  const g = groupsFor(data, doc);
  const readers = g.public ? t("alle, auch Website-Besucher") : g.everyone ? t("alle Mitarbeitenden") : g.yes.map((x) => x.name).join(", ");
  return (
    <div className="wall-tip" style={style} aria-hidden>
      <p>{doc.title}</p>
      {blocked && <span className="font-medium text-mark">{t("Für diese Auswahl gesperrt")}</span>}
      <span>
        {doc.hits === 0
          ? t("Noch nie Quelle einer Antwort {period}", { period: period ?? "" })
          : t("{n}-mal Quelle einer Antwort {period}", { n: doc.hits, period: period ?? "" })}
      </span>
      {readers && <span>{t("Lesen dürfen: {names}", { names: readers })}</span>}
    </div>
  );
}

/** Erklärt die vier Striche */
export function WallLegend({ blocked = true, className }: { blocked?: boolean; className?: string }) {
  const { t } = useI18n();
  return (
    <ul className={cn("flex flex-wrap gap-x-6 gap-y-2 text-[15px]", className)}>
      <li>
        <span className="doc on use-0">{t("darf gelesen werden")}</span>
      </li>
      <li>
        <span className="doc on use-1">{t("war Quelle")}</span>
      </li>
      <li>
        <span className="doc on use-3">{t("oft Quelle")}</span>
      </li>
      {blocked && (
        <li className="flex items-center gap-2">
          <i className="bar inline-block h-[1.15em] w-14" aria-hidden />
          {t("gesperrt")}
        </li>
      )}
    </ul>
  );
}
