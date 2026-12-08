"use client";

import { Fragment } from "react";
import { cn } from "@/lib/utils";

/** Antworttext mit klickbaren Quellenmarkern [1], [2] … und einfachen Aufzählungen. */
export function AnswerText({
  text,
  onMarker,
  activeMarker,
  available,
}: {
  text: string;
  onMarker?: (marker: number) => void;
  activeMarker?: number | null;
  available?: Set<number>;
}) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((line, i) => {
        const bullet = /^\s*[-•]\s+/.test(line);
        const body = line.replace(/^\s*[-•]\s+/, "");
        if (!body.trim()) return null;
        return (
          <p key={i} className={cn(bullet && "relative pl-4")}>
            {bullet && (
              <span className="absolute left-0 text-muted-foreground" aria-hidden>
                •
              </span>
            )}
            {body.split(/(\[\d+\])/g).map((part, j) => {
              const m = /^\[(\d+)\]$/.exec(part);
              if (!m) return <Fragment key={j}>{part}</Fragment>;
              const n = Number(m[1]);
              const ok = !available || available.has(n);
              return (
                <button
                  key={j}
                  type="button"
                  disabled={!ok || !onMarker}
                  onClick={() => onMarker?.(n)}
                  aria-label={`Quelle ${n} anzeigen`}
                  className={cn(
                    "mx-0.5 inline-grid h-5 min-w-5 place-items-center rounded-md px-1 align-text-top text-[11px] font-semibold tabular transition-colors",
                    activeMarker === n
                      ? "bg-primary text-primary-foreground"
                      : "bg-primary-soft text-primary hover:bg-primary hover:text-primary-foreground",
                  )}
                >
                  {n}
                </button>
              );
            })}
          </p>
        );
      })}
    </div>
  );
}
