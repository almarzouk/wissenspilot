"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Live, useNow } from "@/components/viz";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const RANGES = ["7", "30", "60"] as const;
export type Range = (typeof RANGES)[number];

export function useRangeOptions() {
  const { t } = useI18n();
  return RANGES.map((value) => ({ value, label: t("{n} Tage", { n: value }) }));
}

/** Eine Zeile ganz oben: wer, welcher Tag, wie frisch die Zahlen sind */
export function Dateline({ name, updatedAt, busy, onRefresh }: { name: string; updatedAt: number; busy: boolean; onRefresh: () => void }) {
  const { t, locale } = useI18n();
  const now = useNow(60_000);
  const date = now === null ? null : new Date(now);
  const hour = date ? Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" }).format(date)) : 12;
  const hello = hour >= 4 && hour < 11 ? t("Guten Morgen, {name}", { name }) : hour >= 11 && hour < 18 ? t("Guten Tag, {name}", { name }) : t("Guten Abend, {name}", { name });
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 text-[15px]">
      <p>
        <span className="font-medium">{hello}</span>
        <span className="text-muted-foreground">
          {date && ` · ${new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" }).format(date)}`}
        </span>
      </p>
      <Live
        updatedAt={updatedAt}
        busy={busy}
        onRefresh={onRefresh}
        refresh={t("Jetzt aktualisieren")}
        ago={(s) => (s < 10 ? t("Gerade aktualisiert") : s < 60 ? t("Aktualisiert vor {n} Sek.", { n: s }) : t("Aktualisiert vor {n} Min.", { n: Math.round(s / 60) }))}
      />
    </div>
  );
}

/** Filterzeile direkt unter der Datumszeile */
export function FilterRow({ children }: { children: ReactNode }) {
  return <div className="-ml-3 flex flex-wrap items-center gap-x-6 gap-y-1 max-lg:[&_.vz-choice]:flex-nowrap max-lg:[&_.vz-choice]:overflow-x-auto max-lg:[&_.vz-choice]:pb-1">{children}</div>;
}

export interface MarkRow {
  key: string;
  label: string;
  value: number;
  shown: string;
  note?: string;
  href?: string;
}

/** Rangliste, in der der Textmarker selbst der Balken ist: je länger der Strich, desto größer der Wert. */
export function MarkBars({ rows, onPick, picked, tone = "mark" }: { rows: MarkRow[]; onPick?: (key: string) => void; picked?: string | null; tone?: "mark" | "red" }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="mbars">
      {rows.map((r, i) => {
        const body = (
          <>
            <span className="mbar-line">
              <i style={{ width: `${r.value && Math.max(1.5, (r.value / top) * 100)}%`, transitionDelay: `${i * 40}ms` }} className={cn(tone === "red" && "red")} aria-hidden />
              <span>{r.label}</span>
            </span>
            <b>{r.shown}</b>
            {r.note && <small>{r.note}</small>}
          </>
        );
        return (
          <li key={r.key} className={cn(picked && picked !== r.key && "off")}>
            {r.href ? (
              <Link href={r.href}>{body}</Link>
            ) : onPick ? (
              <button type="button" aria-pressed={picked === r.key} onClick={() => onPick(r.key)}>
                {body}
              </button>
            ) : (
              <div>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Leere Stelle in einer Auswertung */
export function Blank({ children }: { children: ReactNode }) {
  return (
    <div className="py-6">
      <p className="max-w-md text-[17px] leading-relaxed text-muted-foreground">{children}</p>
      <div aria-hidden className="mt-7 space-y-6">
        <i className="block h-0.5 bg-border" />
        <i className="block h-0.5 w-3/4 bg-border" />
      </div>
    </div>
  );
}
