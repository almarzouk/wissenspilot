"use client";

import { useRef, useState } from "react";
import { Ribbons } from "@/components/archive/ribbons";
import { Choice } from "@/components/viz";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ASKERS, SAMPLES, type Asker } from "./samples";

/** Das Kernstück zum Ausprobieren: Jeder Satz der Antwort zieht einen Markerstrich zu seiner Fundstelle. */
export function AnswerStage() {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [id, setId] = useState(SAMPLES[0]!.id);
  const [asker, setAsker] = useState<Asker>("personal");
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const s = SAMPLES.find((x) => x.id === id)!;
  const allowed = s.readers.includes(asker);
  const active = allowed ? (hover ?? pinned) : null;
  const cited = new Set(s.answer.map((a) => a.from));
  const run = `${id}-${asker}`;
  const choose = (next: { id?: string; asker?: Asker }) => {
    if (next.id) setId(next.id);
    if (next.asker) setAsker(next.asker);
    setHover(null);
    setPinned(null);
  };

  return (
    <section className="bg-desk" aria-label={t("Beispiel zum Ausprobieren")}>
      <div className="mx-auto max-w-[1440px] px-5 pt-5 pb-16 lg:px-14 lg:pb-24">
        <div className="-ml-3 flex flex-wrap items-center justify-between gap-x-10 gap-y-1 [&_.vz-choice]:max-w-full max-lg:[&_.vz-choice]:flex-nowrap max-lg:[&_.vz-choice]:overflow-x-auto">
          <Choice label={t("Frage")} value={id} onChange={(v) => choose({ id: v })} options={SAMPLES.map((x) => ({ value: x.id, label: x.question }))} />
          <Choice label={t("Wer fragt?")} value={asker} onChange={(v) => choose({ asker: v })} options={ASKERS.map((a) => ({ ...a, label: t(a.label) }))} />
        </div>

        <div ref={box} className="relative mt-6 grid gap-x-28 gap-y-10 lg:mt-7 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
          <Ribbons key={`r-${run}`} box={box} active={active} delay={700} pairs={allowed ? s.answer.map((a) => ({ key: a.from, from: `a-${a.from}`, to: `q-${a.from}` })) : []} />
          <div key={`a-${run}`} lang="de" aria-live="polite" className="relative z-10 lg:pt-4">
            <p className="text-[clamp(1.125rem,1rem+0.5vw,1.375rem)] tracking-[-0.02em] text-muted-foreground">{s.question}</p>
            {allowed ? (
              <div className="mt-5 -ml-[0.34em] space-y-5 text-[clamp(1.5rem,1rem+1.9vw,2.6rem)] leading-[1.22] font-medium tracking-[-0.04em]">
                {s.answer.map((a, i) => (
                  <p key={a.from}>
                    <span
                      role="button"
                      tabIndex={0}
                      data-rib={`a-${a.from}`}
                      aria-pressed={pinned === a.from}
                      className={cn("hl hl-draw hl-lines cursor-pointer", active && active !== a.from && "[--sweep:0%]")}
                      style={{ animationDelay: `${150 + i * 220}ms` }}
                      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(a.from)}
                      onPointerLeave={() => setHover(null)}
                      onClick={() => setPinned(pinned === a.from ? null : a.from)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" && e.key !== " ") return;
                        e.preventDefault();
                        setPinned(pinned === a.from ? null : a.from);
                      }}
                    >
                      {a.text}
                    </span>
                  </p>
                ))}
              </div>
            ) : (
              <>
                <p className="mt-5 text-[clamp(1.5rem,1rem+1.9vw,2.6rem)] leading-[1.22] font-medium tracking-[-0.04em]">
                  <span className="wavy">{t("Keine Antwort in freigegebenen Quellen.")}</span>
                </p>
                <p className="mt-6 max-w-md text-[17px] leading-relaxed">{t("Die Antwort steht im Archiv, aber nicht für diese Gruppe. WissensPilot sucht nur dort, wo die Person lesen darf, und verrät auch nicht, dass es das Dokument gibt.")}</p>
              </>
            )}
          </div>

          <div lang="de" className="bg-white px-6 py-7 sm:px-10 sm:py-9">
            <div className="relative z-10 -ml-[0.34em]">
            <p className="text-[15px] text-muted-foreground">
              <span className={cn("doc hl-lines cursor-auto", allowed ? "" : "off")}>{s.collection}</span>
            </p>
            <h2 className="mt-1 -ml-[3px] text-[26px] leading-tight font-semibold tracking-[-0.035em]">
              <span className={cn("doc hl-lines cursor-auto", allowed ? "" : "off")}>{s.document}</span>
            </h2>
            {s.sections.map((sec) => (
              <div key={sec.heading} className="mt-6">
                <h3 className="text-[17px] font-semibold tracking-[-0.02em]">
                  <span className={cn("doc hl-lines cursor-auto", allowed ? "" : "off")}>{sec.heading}</span>
                </h3>
                {sec.lines.map((l) => {
                  const hit = cited.has(l.id);
                  const on = allowed && hit && (!active || active === l.id);
                  return (
                    <p key={`${run}-${l.id}`} className="mt-1 text-[16px] leading-[1.75]">
                      <span
                        data-rib={`q-${l.id}`}
                        className={cn("doc hl-lines", !allowed && "off", on && "on", !hit && "cursor-auto")}
                        onPointerEnter={(e) => allowed && hit && e.pointerType === "mouse" && setHover(l.id)}
                        onPointerLeave={() => setHover(null)}
                      >
                        {l.text}
                      </span>
                    </p>
                  );
                })}
              </div>
            ))}
            <p className="mt-8 pl-[0.34em] text-[15px] text-muted-foreground">{allowed ? t("Seite {n}", { n: s.page }) : t("Für diese Gruppe gesperrt")}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
