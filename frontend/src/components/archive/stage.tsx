"use client";

import { Search } from "lucide-react";
import { useId } from "react";
import { Marked } from "@/components/app/rich";
import { Choice } from "@/components/viz";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { EVERYTHING, slug, VISITOR, type WallData } from "./model";

/** Wer liest? Alle Gruppen als Wörter, dazu das ganze Archiv und die Besucher der Website. */
export function LensChoice({ data, lens, onLens }: { data: WallData; lens: string; onLens: (lens: string) => void }) {
  const { t } = useI18n();
  return (
    <Choice
      label={t("Wer liest?")}
      value={lens}
      onChange={onLens}
      options={[
        { value: EVERYTHING, label: t("Alles") },
        ...data.groups.filter((g) => !g.everyone).map((g) => ({ value: slug(g.name), label: g.name })),
        { value: VISITOR, label: t("Website-Besucher") },
      ]}
    />
  );
}

/** Der Satz über dem Bild. Er ändert sich mit der Auswahl. */
export function ArchiveHeadline({
  data,
  readable,
  lens,
  as: Tag = "h1",
  className,
}: {
  data: WallData;
  readable: Set<string> | null;
  lens: string;
  as?: "h1" | "h2";
  className?: string;
}) {
  const { t } = useI18n();
  const m = data.documents.length;
  const group = data.groups.find((g) => slug(g.name) === lens);
  const text = !readable
    ? data.collections.length === 1
      ? t("Das Archiv hat [[{n} Dokumente]] in einer Sammlung.", { n: m })
      : t("Das Archiv hat [[{n} Dokumente]] in {m} Sammlungen.", { n: m, m: data.collections.length })
    : lens === VISITOR
      ? t("Website-Besucher lesen [[{n} von {m}]] Dokumenten.", { n: readable.size, m })
      : t("{group} liest [[{n} von {m}]] Dokumenten.", { group: group?.name ?? "", n: readable.size, m });
  return (
    <Tag className={cn("display text-[clamp(2.25rem,1.3rem+3.4vw,4.25rem)]", className)} aria-live="polite">
      <Marked text={text} />
    </Tag>
  );
}

export function WallSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="relative w-full sm:w-64">
      <label htmlFor={id} className="sr-only">
        {t("Im Archiv markieren")}
      </label>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2" aria-hidden />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("Im Archiv markieren")}
        className="field h-11 w-full pr-3 pl-10 text-[15px] placeholder:text-muted-foreground"
      />
    </div>
  );
}
