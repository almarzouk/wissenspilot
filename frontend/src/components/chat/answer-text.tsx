"use client";

import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface Segment {
  text: string;
  markers: number[];
}

/** Zerlegt eine Antwort in Zeilen und belegte Abschnitte: Text bis zu seinen Quellenmarkern [1][2]. */
export function parseAnswer(text: string): { bullet: boolean; segments: Segment[] }[] {
  return text
    .split("\n")
    .map((line) => {
      const bullet = /^\s*[-•]\s+/.test(line);
      const body = line.replace(/^\s*[-•]\s+/, "");
      const segments: Segment[] = [];
      for (const part of body.split(/((?:\s*\[\d+\])+)/g)) {
        const marks = [...part.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
        if (marks.length && !part.replace(/\[\d+\]|\s/g, "")) {
          const last = segments.at(-1);
          if (last) last.markers.push(...marks);
        } else if (/^[\s.,;:]*$/.test(part)) {
          const last = segments.at(-1);
          if (last && part.trim()) last.text += part.trim();
        } else segments.push({ text: part.trim(), markers: [] });
      }
      return { bullet, segments };
    })
    .filter((l) => l.segments.length > 0);
}

/** Antworttext: Belegte Sätze sind angestrichen, ihre Nummer öffnet die Fundstelle. Ohne Quelle bleibt der Text weiß. */
export function AnswerText({
  text,
  onMarker,
  activeMarker,
  onHover,
  available,
  ribbon,
}: {
  text: string;
  onMarker?: (marker: number) => void;
  activeMarker?: number | null;
  onHover?: (marker: number | null) => void;
  available?: Set<number>;
  /** Kennung für die Markerstriche zur Quellenspalte */
  ribbon?: string;
}) {
  const { t } = useI18n();
  const seen = new Set<number>();
  return (
    <div className="-ml-[0.34em] space-y-3">
      {parseAnswer(text).map((line, i) => (
        <p key={i} className={cn(line.bullet && "pl-6")}>
          {line.segments.map((s, j) => {
            const marks = [...new Set(s.markers)].filter((n) => !available || available.has(n));
            const own = marks.length > 0;
            const dim = own && activeMarker != null && !marks.includes(activeMarker);
            return (
              <span
                key={j}
                className={cn("px-[0.34em]", own && "hl hl-lines", dim && "[--sweep:0%]")}
                onPointerEnter={own && onHover ? (e) => e.pointerType === "mouse" && onHover(marks[0]!) : undefined}
                onPointerLeave={own && onHover ? () => onHover(null) : undefined}
              >
                {s.text}
                {marks.map((n) => {
                  const first = !seen.has(n);
                  seen.add(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      disabled={!onMarker}
                      data-rib={ribbon && first ? `${ribbon}-m${n}` : undefined}
                      onClick={() => onMarker?.(n)}
                      aria-label={t("Quelle {n} anzeigen", { n })}
                      className="ml-1.5 inline-grid h-[1.45em] min-w-[1.45em] place-items-center bg-foreground px-1 align-[0.12em] text-[0.68em] leading-none font-semibold text-white hover:bg-white hover:text-foreground"
                    >
                      {n}
                    </button>
                  );
                })}{" "}
              </span>
            );
          })}
        </p>
      ))}
    </div>
  );
}
