"use client";

import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Send } from "lucide-react";
import { useState } from "react";
import { Field, FormDialog, selectClass, useAction } from "@/components/app/form";
import { PageHeader, StatusBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, type S } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { ARTICLE_STATUS } from "@/lib/labels";

type Article = S<"ArticleOut">;

function Editor({ a, trigger }: { a?: Article; trigger: React.ReactNode }) {
  const [f, setF] = useState({ title: a?.title ?? "", body: a?.body ?? "" });
  const save = useAction(
    () => (a ? api(`/articles/${a.id}`, { method: "PATCH", body: f }) : api("/articles", { method: "POST", body: f })),
    { success: "Artikel gespeichert.", invalidate: [["articles"]] },
  );
  return (
    <FormDialog
      wide
      trigger={trigger}
      title={a ? "Artikel bearbeiten" : "Neuer Artikel"}
      submitLabel="Speichern"
      pending={save.isPending}
      disabled={f.title.length < 3 || f.body.length < 10}
      onSubmit={() => save.mutateAsync()}
    >
      <Field label="Titel" htmlFor={`a-t-${a?.id ?? "neu"}`} required>
        <Input id={`a-t-${a?.id ?? "neu"}`} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      </Field>
      <Field label="Inhalt (Markdown)" htmlFor={`a-b-${a?.id ?? "neu"}`} required>
        <Textarea id={`a-b-${a?.id ?? "neu"}`} rows={10} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
      </Field>
    </FormDialog>
  );
}

function Publish({ a, collections }: { a: Article; collections: S<"CollectionOut">[] }) {
  const [col, setCol] = useState(a.collection_id ?? collections[0]?.id ?? "");
  const pub = useAction(() => api(`/articles/${a.id}/publish`, { method: "POST", body: { collection_id: col } }), {
    success: "Veröffentlicht und indexiert. Der Assistent kann ihn ab sofort zitieren.",
    invalidate: [["articles"], ["documents"]],
  });
  return (
    <FormDialog
      trigger={
        <Button size="sm">
          <Send /> Veröffentlichen
        </Button>
      }
      title="Artikel veröffentlichen"
      description="Der Artikel wird als Dokument in der gewählten Sammlung indexiert und gilt mit deren Berechtigungen."
      submitLabel="Veröffentlichen"
      pending={pub.isPending}
      onSubmit={() => pub.mutateAsync()}
    >
      <Field label="Sammlung" htmlFor={`p-${a.id}`}>
        <select id={`p-${a.id}`} className={selectClass} value={col} onChange={(e) => setCol(e.target.value)}>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
    </FormDialog>
  );
}

export default function Articles() {
  const q = useQuery({ queryKey: ["articles"], queryFn: () => api<Article[]>("/articles") });
  const cols = useQuery({ queryKey: ["collections"], queryFn: () => api<S<"CollectionOut">[]>("/collections") });
  return (
    <>
      <PageHeader
        title="Artikel"
        description="Wissensartikel schließen Lücken, die Analysen und Übergaben zeigen. Veröffentlichte Artikel werden zur Quelle für den Assistenten."
        actions={
          <Editor
            trigger={
              <Button>
                <Plus /> Neuer Artikel
              </Button>
            }
          />
        }
      />
      <QueryView query={q} empty={<EmptyState title="Noch keine Artikel" />}>
        {(list) => (
          <ul>
            {list.map((a) => (
              <li key={a.id} className="border-t-2 border-foreground pt-5 pb-9">
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-0 flex-1 max-sm:mb-1 max-sm:basis-full">
                    <h2 className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[24px] leading-tight font-semibold tracking-[-0.035em]">
                      {a.title} <StatusBadge map={ARTICLE_STATUS} value={a.status} />
                    </h2>
                    <p className="mt-1 text-[15px] text-muted-foreground">
                      {a.author_name} · {fmtDateTime(a.published_at ?? a.created_at)}
                      {a.handover_id ? " · aus einer Übergabe" : ""}
                    </p>
                  </div>
                  <Editor
                    a={a}
                    trigger={
                      <Button variant="outline" size="sm">
                        <Pencil /> Bearbeiten
                      </Button>
                    }
                  />
                  {a.status !== "published" && cols.data && <Publish a={a} collections={cols.data} />}
                </div>
                <p className="mt-3 line-clamp-5 max-w-3xl text-[17px] leading-[1.65] whitespace-pre-wrap">{a.body.replace(/^#+\s*/gm, "")}</p>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
