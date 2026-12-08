"use client";

import { useQuery } from "@tanstack/react-query";
import { Eye, Globe, Lock, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field, FormDialog, selectClass, useAction } from "@/components/app/form";
import { PageHeader, ToneBadge } from "@/components/app/page";
import { QueryView } from "@/components/app/states";
import { GroupPicker } from "@/components/content/group-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, type S } from "@/lib/api";
import { number } from "@/lib/format";
import { cn } from "@/lib/utils";

type Collection = S<"CollectionOut">;

const COLORS: Record<string, string> = {
  blue: "bg-sky-600",
  green: "bg-emerald-600",
  amber: "bg-amber-500",
  rose: "bg-rose-600",
  violet: "bg-violet-600",
  slate: "bg-slate-500",
  teal: "bg-teal-600",
};

function PermissionsDialog({ c }: { c: Collection }) {
  const [ids, setIds] = useState<string[]>(c.groups.map((g) => g.id));
  const save = useAction(() => api(`/collections/${c.id}/permissions`, { method: "PUT", body: { group_ids: ids } }), {
    success: "Berechtigungen gespeichert. Sie gelten sofort für Suche und Assistent.",
    invalidate: [["collections"]],
  });
  return (
    <FormDialog
      trigger={
        <Button variant="outline" size="sm">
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
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Sichtbarkeit" htmlFor="c-vis">
          <select id="c-vis" className={selectClass} value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}>
            <option value="restricted">Nur freigegebene Gruppen</option>
            <option value="public">Öffentlich (inkl. Website-Chat)</option>
          </select>
        </Field>
        <Field label="Farbe" htmlFor="c-col">
          <select id="c-col" className={selectClass} value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })}>
            {Object.keys(COLORS).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={f.pii_redaction} onChange={(e) => setF({ ...f, pii_redaction: e.target.checked })} />
        Personenbezogene Daten (E-Mail, Telefon, IBAN) beim Einlesen schwärzen
      </label>
    </FormDialog>
  );
}

export default function Collections() {
  const q = useQuery({ queryKey: ["collections"], queryFn: () => api<Collection[]>("/collections") });
  return (
    <>
      <PageHeader
        title="Sammlungen"
        description="Sammlungen bündeln Dokumente und tragen die Berechtigungen. Einzelne Dokumente können zusätzlich enger freigegeben werden."
        actions={<CreateDialog />}
      />
      <QueryView query={q}>
        {(cols) => (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {cols.map((c) => (
              <li key={c.id} className="flex flex-col rounded-2xl border bg-card p-5 shadow-[var(--shadow-card)]">
                <div className="flex items-start gap-3">
                  <span className={cn("mt-1 size-3 shrink-0 rounded-full", COLORS[c.color] ?? "bg-slate-500")} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold">{c.name}</h2>
                    <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{c.description || "Ohne Beschreibung"}</p>
                  </div>
                  {c.visibility === "public" ? (
                    <ToneBadge tone="info">
                      <Globe className="size-3" aria-hidden /> Öffentlich
                    </ToneBadge>
                  ) : (
                    <ToneBadge tone="neutral">
                      <Lock className="size-3" aria-hidden /> Eingeschränkt
                    </ToneBadge>
                  )}
                </div>
                <p className="mt-4 text-sm tabular">
                  {number(c.document_count)} Dokumente · {number(c.chunk_count)} Abschnitte
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {c.groups.length === 0 && c.visibility !== "public" ? (
                    <span className="text-xs text-warning">Noch keiner Gruppe freigegeben</span>
                  ) : (
                    c.groups.map((g) => (
                      <span key={g.id} className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">
                        {g.name}
                      </span>
                    ))
                  )}
                </div>
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/dokumente?collection_id=${c.id}`}>
                      <Eye /> Dokumente
                    </Link>
                  </Button>
                  <PermissionsDialog c={c} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
