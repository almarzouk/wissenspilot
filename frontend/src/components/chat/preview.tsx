"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { ErrorState, LoadingState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, fileUrl, type S } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

type Preview = S<"PreviewOut">;

/** Zeigt die Seite des Quelldokuments und markiert die zitierte Passage. */
export function SourcePreview({
  citationId,
  onClose,
}: {
  citationId: string | null;
  onClose: () => void;
}) {
  const q = useQuery({
    queryKey: ["citation-preview", citationId],
    queryFn: () => api<Preview>(`/citations/${citationId}/preview`),
    enabled: !!citationId,
  });
  const { t } = useI18n();
  const mark = useRef<HTMLElement>(null);
  useEffect(() => {
    if (q.data) setTimeout(() => mark.current?.scrollIntoView({ block: "center" }), 60);
  }, [q.data]);
  const d = q.data;
  return (
    <Dialog open={!!citationId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88dvh] max-w-3xl gap-0 overflow-hidden p-0">
        <DialogHeader className="px-6 pt-7 pb-4 sm:px-10">
          <DialogTitle className="pr-8 text-[28px] leading-tight">{d?.title ?? t("Quelle")}</DialogTitle>
          <DialogDescription>
            {d
              ? `${t("Seite {n} von {m}", { n: d.page, m: d.page_count })}${d.heading ? ` · ${t("Abschnitt „{name}“", { name: d.heading })}` : ""}`
              : t("Fundstelle wird geladen …")}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[62dvh] overflow-y-auto border-t px-6 py-6 scrollbar-thin sm:px-10">
          {q.isPending ? (
            <LoadingState rows={6} />
          ) : q.isError ? (
            <ErrorState error={q.error} />
          ) : d ? (
            <article className="text-[17px] leading-[1.75] whitespace-pre-wrap">
              {d.text.slice(0, d.highlight_start)}
              <mark ref={mark} className="cite-hl">
                {d.text.slice(d.highlight_start, d.highlight_end)}
              </mark>
              {d.text.slice(d.highlight_end)}
            </article>
          ) : null}
        </div>
        {d?.can_download && (
          <div className="flex justify-end border-t-2 border-foreground px-6 py-3 sm:px-10">
            <Button asChild variant="outline">
              <a href={fileUrl(`/documents/${d.document_id}/file`)}>
                {t("Original herunterladen")}
              </a>
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
