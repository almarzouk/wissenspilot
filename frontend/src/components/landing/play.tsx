"use client";

import { useId, useMemo, useState } from "react";
import { EVERYTHING, groupsFor, readableFor } from "@/components/archive/model";
import { ArchiveHeadline, LensChoice, WallSearch } from "@/components/archive/stage";
import { ArchiveWall, WallLegend } from "@/components/archive/wall";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PII_TEXT, redact, SAMPLE_ARCHIVE } from "./samples";

/** Dieselbe Archivansicht wie in der App, mit einem kleinen Beispielbestand */
export function SampleArchive() {
  const { t } = useI18n();
  const [lens, setLens] = useState("vertrieb");
  const [query, setQuery] = useState("");
  const [doc, setDoc] = useState<string | null>(null);
  const readable = useMemo(() => readableFor(SAMPLE_ARCHIVE, lens), [lens]);
  const picked = SAMPLE_ARCHIVE.documents.find((d) => d.id === doc);
  const g = picked && groupsFor(SAMPLE_ARCHIVE, picked);
  return (
    <section className="mx-auto max-w-[1440px] px-5 pt-20 lg:px-14 lg:pt-28" aria-label={t("Rechte ausprobieren")}>
      <ArchiveHeadline as="h2" data={SAMPLE_ARCHIVE} readable={readable} lens={lens} className="max-w-[15em]" />
      <p className="mt-5 max-w-2xl text-[18px] leading-relaxed">
        {t("Rechte hängen an Gruppen und Sammlungen, einzelne Dokumente lassen sich enger sperren. Wählen Sie eine Gruppe und sehen Sie, was übrig bleibt.")}
      </p>
      <div className="mt-8 -ml-3 max-lg:[&_.vz-choice]:flex-nowrap max-lg:[&_.vz-choice]:overflow-x-auto">
        <LensChoice data={SAMPLE_ARCHIVE} lens={lens} onLens={setLens} />
      </div>
      <div className="mt-6 mb-7 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <WallLegend blocked={lens !== EVERYTHING} />
        <WallSearch value={query} onChange={setQuery} />
      </div>
      <ArchiveWall data={SAMPLE_ARCHIVE} readable={readable} query={query} onPickDocument={(id) => setDoc(id === doc ? null : id)} period={t("im Beispiel")} />
      <p className="mt-3 min-h-14 text-[16px]" aria-live="polite">
        {picked && g ? (
          <>
            <b className="font-semibold">{picked.title}</b> {t("dürfen lesen:")}{" "}
            <span className="hl">{g.public ? t("Alle, auch Website-Besucher") : g.everyone ? t("Alle Mitarbeitenden") : g.yes.map((x) => x.name).join(", ")}</span>
          </>
        ) : (
          <span className="text-muted-foreground">{t("Beispielbestand mit {n} Titeln. Ein Klick auf einen Titel zeigt, wer ihn lesen darf.", { n: SAMPLE_ARCHIVE.documents.length })}</span>
        )}
      </p>
    </section>
  );
}

/** Schwärzung beim Einlesen, mit denselben Mustern wie im Backend */
export function RedactionPlay() {
  const { t } = useI18n();
  const id = useId();
  const [text, setText] = useState(PII_TEXT);
  const parts = useMemo(() => redact(text), [text]);
  const n = parts.filter(([, l]) => l).length;
  return (
    <section className="min-w-0">
      <h2 className="display text-[clamp(1.75rem,1.2rem+1.6vw,2.75rem)]">{t("Kontaktdaten kommen gar nicht erst ins Archiv")}</h2>
      <p className="mt-4 max-w-xl text-[17px] leading-relaxed">
        {t("Beim Einlesen werden E-Mail-Adressen, Telefonnummern und IBAN geschwärzt. Schreiben Sie etwas in das Feld.")}
      </p>
      <label htmlFor={id} className="mt-7 block text-[15px] font-medium">
        {t("Ihr Text")}
      </label>
      <textarea
        id={id}
        rows={4}
        value={text}
        maxLength={600}
        onChange={(e) => setText(e.target.value)}
        className="field mt-1.5 w-full resize-y p-4 text-[17px] leading-relaxed"
      />
      <p className="mt-6 text-[15px] font-medium">{t("So landet er im Archiv")}</p>
      <p className="mt-1.5 min-h-28 text-[19px] leading-[1.75] break-words" aria-live="polite">
        {parts.map(([s, label], i) =>
          label ? (
            <span key={i} className="bg-foreground px-2 py-0.5 text-[15px] whitespace-nowrap text-white">
              {t("{label} entfernt", { label: t(label) })}
            </span>
          ) : (
            <span key={i}>{s}</span>
          ),
        )}
      </p>
      <p className="mt-2 text-[15px] text-muted-foreground">{n === 1 ? t("1 Angabe geschwärzt") : t("{n} Angaben geschwärzt", { n })}</p>
    </section>
  );
}

const ACTIVE = 96.9;
const ALLOWED = 5;

/** Freigaberegel für neue Such-Einstellungen: Wer zu viel verschlechtert, kommt nicht durch. */
export function GatePlay() {
  const { t, locale } = useI18n();
  const id = useId();
  const [rate, setRate] = useState(84.4);
  const floor = ACTIVE - ALLOWED;
  const ok = rate >= floor;
  const pct = (v: number) => `${v.toLocaleString(locale === "en" ? "en-GB" : "de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
  const at = (v: number) => `${((v - 70) / 30) * 100}%`;
  return (
    <section className="min-w-0">
      <h2 className="display text-[clamp(1.75rem,1.2rem+1.6vw,2.75rem)]">{t("Schlechtere Suche kommt nicht durch")}</h2>
      <p className="mt-4 max-w-xl text-[17px] leading-relaxed">
        {t("Jede neue Einstellung beantwortet erst einen festen Satz Testfragen. Findet sie deutlich seltener die richtige Quelle, bleibt die alte aktiv.")}
      </p>
      <label htmlFor={id} className="mt-7 block text-[15px] font-medium">
        {t("Trefferquote der neuen Einstellung")}
      </label>
      <p className="mt-1 text-[clamp(2.75rem,2rem+3vw,4.5rem)] leading-none font-medium tracking-[-0.05em] tabular">{pct(rate)}</p>
      <div className="relative mt-8 pb-8">
        <div className="relative h-9 bg-desk" aria-hidden>
          <i className="absolute inset-y-0 left-0 transition-[background] duration-300" style={{ width: at(rate), background: ok ? "var(--mark)" : "var(--ink)" }} />
          <i className="absolute -inset-y-1.5 w-0.5 bg-destructive" style={{ left: at(floor) }} />
          <i className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: at(ACTIVE) }} />
          <i className="absolute -inset-y-2 w-2.5 -translate-x-1/2 border-2 border-foreground bg-white" style={{ left: at(rate) }} />
        </div>
        <input
          id={id}
          type="range"
          min={70}
          max={100}
          step={0.1}
          value={rate}
          aria-valuetext={`${pct(rate)}, ${ok ? t("wird übernommen") : t("wird abgelehnt")}`}
          onChange={(e) => setRate(Number(e.target.value))}
          className="absolute inset-x-0 top-0 h-9 w-full cursor-ew-resize opacity-0 [&:focus-visible+span]:outline-3"
        />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-9 outline-offset-4 outline-ring" />
        <span className="absolute bottom-0 -translate-x-full pr-1.5 text-[14px] whitespace-nowrap text-destructive" style={{ left: at(floor) }}>
          {t("Grenze {n}", { n: pct(floor) })}
        </span>
        <span className="absolute bottom-0 -translate-x-full pr-1 text-[14px] whitespace-nowrap max-sm:hidden" style={{ left: at(ACTIVE) }}>
          {t("aktiv {n}", { n: pct(ACTIVE) })}
        </span>
      </div>
      <p className="mt-6 text-[22px] leading-snug font-medium tracking-[-0.025em]" aria-live="polite">
        <span className={cn("hl", ok ? "" : "hl-red")}>{ok ? t("Wird übernommen.") : t("Abgelehnt.")}</span>{" "}
        {ok
          ? rate >= ACTIVE
            ? t("Sie findet mindestens so oft die richtige Quelle wie bisher.")
            : t("Der Verlust bleibt unter {n} Punkten.", { n: ALLOWED })
          : t("Sie verliert {n} Punkte, erlaubt sind {m}.", { n: (ACTIVE - rate).toLocaleString(locale === "en" ? "en-GB" : "de-DE", { maximumFractionDigits: 1 }), m: ALLOWED })}
      </p>
    </section>
  );
}
