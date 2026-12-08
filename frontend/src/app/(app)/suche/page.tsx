"use client";

import { useQuery } from "@tanstack/react-query";
import { FileSearch, Search as SearchIcon } from "lucide-react";
import { Suspense } from "react";
import { SearchBox, useListParams } from "@/components/app/data-table";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { api, type S } from "@/lib/api";

function SearchPage() {
  const lp = useListParams();
  const q = lp.get("q");
  const res = useQuery({
    queryKey: ["search", q],
    queryFn: () => api<S<"SearchHit">[]>("/search", { query: { q } }),
    enabled: q.trim().length >= 2,
  });
  return (
    <>
      <PageHeader
        title="Suche"
        description="Findet Textstellen in allen Dokumenten, die für Sie freigegeben sind, ohne eine Antwort zu formulieren."
      />
      <SearchBox value={q} onChange={(v) => lp.set({ q: v })} placeholder="Suchbegriff, z. B. Wartungsintervall BM-400" className="sm:w-[32rem]" />
      <div className="mt-6">
        {q.trim().length < 2 ? (
          <EmptyState icon={SearchIcon} title="Suchbegriff eingeben" hint="Mindestens zwei Zeichen. Die Suche versteht auch Umschreibungen." />
        ) : (
          <QueryView query={res} empty={<EmptyState icon={FileSearch} title="Keine Treffer" hint="In den für Sie freigegebenen Dokumenten passt nichts zu diesem Begriff." />}>
            {(hits) => (
              <ul className="space-y-3">
                {hits.map((h, i) => (
                  <li key={`${h.document_id}-${i}`} className="rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-medium">{h.title}</p>
                      <span className="text-xs text-muted-foreground tabular">Relevanz {Math.round(h.score * 100)} %</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {h.collection} · Seite {h.page}
                      {h.heading ? ` · ${h.heading}` : ""}
                    </p>
                    <p className="mt-2 line-clamp-3 text-sm text-foreground/90">{h.snippet}</p>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        )}
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <SearchPage />
    </Suspense>
  );
}
