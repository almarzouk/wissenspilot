"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";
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
  const mark = useRef<HTMLElement>(null);
  useEffect(() => {
    if (q.data) setTimeout(() => mark.current?.scrollIntoView({ block: "center" }), 60);
  }, [q.data]);
  const d = q.data;
  return (
    <Dialog open={!!citationId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88dvh] max-w-3xl overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="flex items-center gap-2 pr-8">
            <FileText className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="truncate">{d?.title ?? "Quelle"}</span>
          </DialogTitle>
          <DialogDescription>
            {d
              ? `Seite ${d.page} von ${d.page_count}${d.heading ? ` · Abschnitt „${d.heading}“` : ""}`
              : "Fundstelle wird geladen …"}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[62dvh] overflow-y-auto px-6 py-5 scrollbar-thin">
          {q.isPending ? (
            <LoadingState rows={6} />
          ) : q.isError ? (
            <ErrorState error={q.error} />
          ) : d ? (
            <article className="text-sm leading-relaxed whitespace-pre-wrap">
              {d.text.slice(0, d.highlight_start)}
              <mark ref={mark} className="cite-hl">
                {d.text.slice(d.highlight_start, d.highlight_end)}
              </mark>
              {d.text.slice(d.highlight_end)}
            </article>
          ) : null}
        </div>
        {d?.can_download && (
          <div className="flex justify-end border-t px-6 py-3">
            <Button asChild variant="outline" size="sm">
              <a href={fileUrl(`/documents/${d.document_id}/file`)}>
                <Download /> Original herunterladen
              </a>
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
