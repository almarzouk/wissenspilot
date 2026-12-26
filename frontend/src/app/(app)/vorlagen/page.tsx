"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Field, FormDialog, useAction } from "@/components/app/form";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, type S } from "@/lib/api";

export default function Canned() {
  const q = useQuery({ queryKey: ["canned"], queryFn: () => api<S<"CannedOut">[]>("/canned-replies") });
  const [f, setF] = useState({ title: "", body: "", shortcut: "" });
  const create = useAction(() => api("/canned-replies", { method: "POST", body: f }), {
    success: "Vorlage gespeichert.",
    invalidate: [["canned"]],
    onSuccess: () => setF({ title: "", body: "", shortcut: "" }),
  });
  const remove = useAction((id: string) => api(`/canned-replies/${id}`, { method: "DELETE" }), { success: "Vorlage gelöscht.", invalidate: [["canned"]] });
  return (
    <>
      <PageHeader
        title="Antwortvorlagen"
        description="Wiederkehrende Antworten für Übergaben aus dem Website-Chat."
        actions={
          <FormDialog
            trigger={
              <Button>
                <Plus /> Neue Vorlage
              </Button>
            }
            title="Neue Antwortvorlage"
            submitLabel="Speichern"
            pending={create.isPending}
            disabled={f.title.length < 2 || f.body.length < 2}
            onSubmit={() => create.mutateAsync()}
          >
            <Field label="Titel" htmlFor="cr-t" required>
              <Input id="cr-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            </Field>
            <Field label="Kürzel" htmlFor="cr-s" hint="Kleinbuchstaben, Ziffern, - und _">
              <Input id="cr-s" value={f.shortcut} onChange={(e) => setF({ ...f, shortcut: e.target.value.toLowerCase() })} />
            </Field>
            <Field label="Text" htmlFor="cr-b" required>
              <Textarea id="cr-b" rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
            </Field>
          </FormDialog>
        }
      />
      <QueryView query={q} empty={<EmptyState title="Noch keine Vorlagen" />}>
        {(list) => (
          <ul className="grid gap-x-14 md:grid-cols-2">
            {list.map((c) => (
              <li key={c.id} className="border-t-2 border-foreground pt-4 pb-9">
                <div className="flex items-start gap-2">
                  <h2 className="flex-1 text-[22px] leading-tight font-semibold tracking-[-0.03em]">{c.title}</h2>
                  {c.shortcut && <code className="hl font-sans text-[15px]">/{c.shortcut}</code>}
                  <Button variant="ghost" size="sm" aria-label={`Vorlage ${c.title} löschen`} onClick={() => remove.mutate(c.id)}>
                    <Trash2 />
                  </Button>
                </div>
                <p className="mt-2 text-[17px] leading-[1.65] whitespace-pre-wrap">{c.body}</p>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
