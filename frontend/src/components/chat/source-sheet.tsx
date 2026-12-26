"use client";

import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { parseAnswer } from "./answer-text";

export interface Source {
  marker: number;
  title: string;
  page: number;
  heading?: string;
  quote: string;
}

const words = (s: string) => new Set(s.toLowerCase().match(/[a-zäöüß0-9]{3,}/g) ?? []);

/** Sucht im Zitat den Satz, der am besten zum belegten Antwortsatz passt. */
export function bestSentence(quote: string, claims: string[]): { before: boolean; hit: string; rest: string } {
  const sentences = quote.replace(/\s+/g, " ").trim().match(/.+?(?:[.!?](?=\s+[A-ZÄÖÜ0-9])|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [quote];
  const claim = words(claims.join(" "));
  let best = 0;
  let score = 0;
  sentences.forEach((s, i) => {
    const w = words(s);
    const share = [...w].filter((x) => claim.has(x)).length / Math.sqrt(Math.max(4, w.size));
    if (share > score) [best, score] = [i, share];
  });
  return { before: best > 0, hit: sentences[best] ?? quote, rest: sentences.slice(best + 1).join(" ") };
}

/** Eine Quelle als Blatt neben der Antwort. Der passende Satz ist angestrichen. */
export function SourceSheet({ s, answer, ribbon, active, onOpen, onHover }: { s: Source; answer: string; ribbon: string; active: number | null; onOpen?: () => void; onHover?: (marker: number | null) => void }) {
  const { t } = useI18n();
  const claims = parseAnswer(answer).flatMap((l) => l.segments.filter((x) => x.markers.includes(s.marker)).map((x) => x.text));
  const q = bestSentence(s.quote, claims);
  const dim = active !== null && active !== s.marker;
  const body = (
    <>
      <span className="flex items-baseline gap-2.5">
        <b className="inline-grid size-[22px] shrink-0 place-items-center bg-foreground text-[13px] font-semibold text-white">{s.marker}</b>
        <span className="min-w-0 text-[17px] leading-snug font-semibold tracking-[-0.02em]">{s.title}</span>
      </span>
      <span className="mt-3 line-clamp-6 text-[15px] leading-[1.7]">
        {q.before && "… "}
        <span data-rib={`${ribbon}-s${s.marker}`} className={cn("hl hl-lines -ml-[0.34em]", dim && "[--sweep:0%]")}>
          {q.hit}
        </span>{" "}
        <span className="text-muted-foreground">{q.rest}</span>
      </span>
      <span className="mt-3 flex flex-wrap justify-between gap-x-4 text-[14px] text-muted-foreground">
        <span>
          {t("Seite {n}", { n: s.page })}
          {s.heading ? ` · ${s.heading}` : ""}
        </span>
        {onOpen && <span className="text-foreground underline decoration-[1.5px] underline-offset-4 group-hover:decoration-[3px]">{t("Im Dokument zeigen")}</span>}
      </span>
    </>
  );
  return (
    <li className="bg-white">
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          onPointerEnter={(e) => e.pointerType === "mouse" && onHover?.(s.marker)}
          onPointerLeave={() => onHover?.(null)}
          className="group relative block w-full px-5 py-4 text-left"
        >
          {body}
        </button>
      ) : (
        <div className="px-5 py-4">{body}</div>
      )}
    </li>
  );
}
