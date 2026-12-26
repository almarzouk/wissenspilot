"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field, FormDialog, selectClass, useAction } from "@/components/app/form";
import { PageHeader } from "@/components/app/page";
import { QueryView } from "@/components/app/states";
import { GroupPicker, useGroups } from "@/components/content/group-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, type S } from "@/lib/api";
import { number } from "@/lib/format";

type Collection = S<"CollectionOut">;


function PermissionsDialog({ c }: { c: Collection }) {
  const [ids, setIds] = useState<string[]>(c.groups.map((g) => g.id));
  const save = useAction(() => api(`/collections/${c.id}/permissions`, { method: "PUT", body: { group_ids: ids } }), {
    success: "Berechtigungen gespeichert. Sie gelten sofort für Suche und Assistent.",
    invalidate: [["collections"]],
  });
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <ShieldCheck /> Berechtigungen
        </Button>
      }
      title={`Wer darf „${c.name}“ lesen?`}
      description={
        c.visibility === "public"
          ? "Öffentliche Sammlung: lesbar für alle im Unternehmen und für den Website-Chat."
          : "Nur Mitglieder der gewählten Gruppen finden Inhalte dieser Sammlung."
      }
      submitLabel="Speichern"
      pending={save.isPending}
      onSubmit={() => save.mutateAsync()}
    >
      <GroupPicker value={ids} onChange={setIds} legend="Gruppen mit Lesezugriff" />
    </FormDialog>
  );
}

function CreateDialog() {
  const [f, setF] = useState({ name: "", description: "", visibility: "restricted", color: "green", pii_redaction: true });
  const create = useAction(() => api("/collections", { method: "POST", body: f }), {
    success: "Sammlung angelegt.",
    invalidate: [["collections"]],
    onSuccess: () => setF({ ...f, name: "", description: "" }),
  });
  return (
    <FormDialog
      trigger={
        <Button>
          <Plus /> Neue Sammlung
        </Button>
      }
      title="Neue Sammlung"
      submitLabel="Anlegen"
      pending={create.isPending}
      disabled={f.name.trim().length < 2}
      onSubmit={() => create.mutateAsync()}
    >
      <Field label="Name" htmlFor="c-name" required>
        <Input id="c-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <Field label="Beschreibung" htmlFor="c-desc">
        <Textarea id="c-desc" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </Field>
      <Field label="Sichtbarkeit" htmlFor="c-vis">
        <select id="c-vis" className={selectClass} value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}>
          <option value="restricted">Nur freigegebene Gruppen</option>
          <option value="public">Öffentlich (inkl. Website-Chat)</option>
        </select>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={f.pii_redaction} onChange={(e) => setF({ ...f, pii_redaction: e.target.checked })} />
        Personenbezogene Daten (E-Mail, Telefon, IBAN) beim Einlesen schwärzen
      </label>
    </FormDialog>
  );
}

export default function Collections() {
  const q = useQuery({ queryKey: ["collections"], queryFn: () => api<Collection[]>("/collections") });
  const groups = useGroups();
  return (
    <>
      <PageHeader
        title="Sammlungen"
        description="Sammlungen bündeln Dokumente und tragen die Berechtigungen. Einzelne Dokumente können zusätzlich enger freigegeben werden."
        actions={<CreateDialog />}
      />
      <QueryView query={q}>
        {(cols) => (
          <ul>
            {cols.map((c) => {
              const may = new Set(c.groups.map((g) => g.id));
              const open = c.visibility === "public" || (groups.data ?? []).some((g) => may.has(g.id) && g.name === "Alle Mitarbeitenden");
              return (
                <li key={c.id} className="grid gap-x-10 gap-y-4 border-t-2 border-foreground py-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)_auto]">
                  <div className="min-w-0">
                    <h2 className="text-[clamp(1.5rem,1.2rem+0.9vw,2rem)] leading-tight font-semibold tracking-[-0.04em]">{c.name}</h2>
                    <p className="mt-1.5 max-w-md text-[16px]">{c.description || "Ohne Beschreibung"}</p>
                    <p className="mt-2 text-[15px] text-muted-foreground">
                      {number(c.document_count)} Dokumente · {number(c.chunk_count)} Abschnitte
                    </p>
                  </div>
                  <div>
                    <h3 className="mb-2 text-[15px] text-muted-foreground">Wer das lesen darf</h3>
                    <ul className="flex flex-wrap gap-2 text-[15px]">
                      {c.visibility === "public" ? (
                        <li className="hl">Alle, auch Website-Besucher</li>
                      ) : (
                        (groups.data ?? c.groups)
                          .filter((g) => may.has(g.id) || (!open && g.name !== "Alle Mitarbeitenden"))
                          .map((g) =>
                            may.has(g.id) ? (
                              <li key={g.id} className="hl">
                                {g.name}
                              </li>
                            ) : (
                              <li key={g.id} className="bg-foreground px-2 py-0.5 text-white">
                                {g.name}
                                <span className="sr-only"> (gesperrt)</span>
                              </li>
                            ),
                          )
                      )}
                    </ul>
                    {c.groups.length === 0 && c.visibility !== "public" && <p className="mt-2 text-[15px] text-destructive">Noch keiner Gruppe freigegeben</p>}
                  </div>
                  <div className="flex flex-wrap items-start gap-2 lg:w-44 lg:flex-col lg:items-stretch">
                    <Button asChild variant="outline">
                      <Link href={`/dokumente?collection_id=${c.id}`}>Dokumente</Link>
                    </Button>
                    <PermissionsDialog c={c} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </QueryView>
    </>
  );
}
