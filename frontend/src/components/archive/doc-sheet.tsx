"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Sheet } from "@/components/viz";
import { Button } from "@/components/ui/button";
import { api, type S } from "@/lib/api";
import { relative } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { groupsFor, type Archive } from "./model";

type Logged = S<"LoggedQuestion">;

/** Fragen aus dem anonymen Protokoll: beantwortet gelb, ohne Antwort mit Rotstift. */
export function QuestionLines({ rows }: { rows: Logged[] }) {
  const { t, locale } = useI18n();
  return (
    <ul className="divide-y">
      {rows.map((q, i) => (
        <li key={i} className="py-3">
          <p className="text-[17px] leading-snug">{q.answered ? <span className="hl -ml-[0.34em]">{q.question}</span> : <span className="wavy">{q.question}</span>}</p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {q.answered ? t("Beantwortet") : t("Ohne Antwort")} · {q.channel === "widget" ? t("Website-Chat") : q.channel === "api" ? t("Schnittstelle") : t("Assistent")} · {relative(q.asked_at, locale)}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Ein Dokument aus dem Archivbild: wer es lesen darf und welche Fragen es beantwortet hat. */
export function DocumentSheet({ data, id, days, onClose }: { data: Archive; id: string | null; days: number; onClose: () => void }) {
  const { t, locale } = useI18n();
  const can = useCan();
  const doc = data.documents.find((d) => d.id === id);
  const col = data.collections.find((c) => c.id === doc?.collection_id);
  const log = useQuery({
    queryKey: ["archive", "questions", id, days],
    queryFn: () => api<Logged[]>("/analytics/questions", { query: { document_id: id!, days } }),
    enabled: !!doc && can("analytics"),
  });
  const g = doc ? groupsFor(data, doc) : null;
  return (
    <Sheet
      open={!!doc}
      onClose={onClose}
      close={t("Schließen")}
      title={doc?.title ?? ""}
      note={col ? `${col.name} · ${doc!.pages === 1 ? t("1 Seite") : t("{n} Seiten", { n: doc!.pages })}` : undefined}
      footer={
        doc && (
          <div className="flex flex-wrap gap-3">
            {can("content") && (
              <Button asChild>
                <Link href={`/dokumente/${doc.id}`}>{t("Dokument öffnen")}</Link>
              </Button>
            )}
            <Button asChild variant={can("content") ? "outline" : "default"}>
              <Link href={`/suche?q=${encodeURIComponent(doc.title)}`}>{t("Stellen ansehen")}</Link>
            </Button>
          </div>
        )
      }
    >
      {doc && g && (
        <div className="space-y-7 pt-3">
          <p className="text-[17px] leading-relaxed">
            {doc.hits === 0 ? (
              t("War in den letzten {n} Tagen nie Quelle einer Antwort.", { n: days })
            ) : (
              <>
                {t("War in den letzten {d} Tagen {n}-mal Quelle einer Antwort", { d: days, n: doc.hits })}
                {doc.last_hit ? `, ${t("zuletzt")} ${relative(doc.last_hit, locale)}` : ""}.
              </>
            )}
          </p>
          <div>
            <h3 className="mb-2 font-medium">{can("content") ? t("Wer das lesen darf") : t("Freigegeben über")}</h3>
            <ul className="flex flex-wrap gap-x-2 gap-y-2 text-[15px]">
              {g.public && <li className="hl">{t("Alle, auch Website-Besucher")}</li>}
              {!g.public && g.everyone && <li className="hl">{t("Alle Mitarbeitenden")}</li>}
              {!g.public && !g.everyone && g.yes.map((x) => <li key={x.id} className="hl">{x.name}</li>)}
              {can("content") && !g.public && !g.everyone && g.no.map((x) => (
                <li key={x.id} className="bg-foreground px-2 py-0.5 text-white">
                  {x.name}
                  <span className="sr-only"> ({t("gesperrt")})</span>
                </li>
              ))}
            </ul>
          </div>
          {can("analytics") && !!log.data?.length && (
            <div>
              <h3 className="mb-1 font-medium">{t("Fragen, die hier ihre Antwort fanden")}</h3>
              <QuestionLines rows={log.data} />
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
