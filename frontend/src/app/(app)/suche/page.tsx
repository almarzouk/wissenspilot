"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { SearchBox, useListParams } from "@/components/app/data-table";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { api, type S } from "@/lib/api";

/** Streicht die gesuchten Wörter im Text an, auch als Teil längerer Wörter. */
function Hits({ text, query }: { text: string; query: string }) {
  const words = query.match(/[\p{L}\p{N}-]{3,}/gu) ?? [];
  if (!words.length) return <>{text}</>;
  const rx = new RegExp(`(${words.map((w) => w.replace(/[-]/g, "\\-")).join("|")})`, "giu");
  return (
    <>
      {text.split(rx).map((part, i) =>
        i % 2 ? (
          <span key={i} className="hl -mx-[0.16em] px-[0.16em]">
            {part}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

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
      <SearchBox value={q} onChange={(v) => lp.set({ q: v })} placeholder="Suchbegriff, z. B. Wartungsintervall BM-400" className="[&_input]:h-15 [&_input]:text-[clamp(1.125rem,1rem+0.6vw,1.5rem)] sm:w-full sm:max-w-3xl" />
      <div className="mt-6">
        {q.trim().length < 2 ? (
          <EmptyState title="Suchbegriff eingeben" hint="Mindestens zwei Zeichen. Die Suche versteht auch Umschreibungen." />
        ) : (
          <QueryView query={res} empty={<EmptyState title="Keine Treffer" hint="In den für Sie freigegebenen Dokumenten passt nichts zu diesem Begriff." />}>
            {(hits) => (
              <ul className="max-w-4xl divide-y">
                {hits.map((h, i) => (
                  <li key={`${h.document_id}-${i}`} className="py-6">
                    <h2 className="text-[22px] leading-snug font-semibold tracking-[-0.03em]">
                      <Hits text={h.title} query={q} />
                    </h2>
                    <p className="mt-0.5 text-[15px] text-muted-foreground">
                      {h.collection} · Seite {h.page}
                      {h.heading ? ` · ${h.heading}` : ""} · Relevanz {Math.round(h.score * 100)} %
                    </p>
                    <p className="mt-2.5 line-clamp-4 text-[17px] leading-[1.7]">
                      <Hits text={h.snippet} query={q} />
                    </p>
                    <Link href={`/assistent?frage=${encodeURIComponent(`${q} ${h.title}`)}`} className="link mt-2 inline-block text-[15px]">
                      Den Assistenten dazu fragen
                    </Link>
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
