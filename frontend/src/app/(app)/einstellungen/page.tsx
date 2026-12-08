"use client";

import { useQuery } from "@tanstack/react-query";
import { Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ActionDialog, Field, FormDialog, SubmitButton, useAction } from "@/components/app/form";
import { PageHeader, Panel } from "@/components/app/page";
import { LoadingState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type S } from "@/lib/api";
import { fmtDateTime, number } from "@/lib/format";

function TenantForm() {
  const q = useQuery({ queryKey: ["tenant"], queryFn: () => api<S<"TenantOut">>("/tenant") });
  const [f, setF] = useState({ name: "", industry: "", city: "" });
  useEffect(() => {
    if (q.data) setF({ name: q.data.name, industry: q.data.industry, city: q.data.city });
  }, [q.data]);
  const save = useAction(() => api("/tenant", { method: "PATCH", body: f }), { success: "Gespeichert.", invalidate: [["tenant"], ["auth", "me"]] });
  if (q.isPending) return <LoadingState rows={3} />;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Field label="Name" htmlFor="t-n">
        <Input id="t-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Branche" htmlFor="t-i">
          <Input id="t-i" value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })} />
        </Field>
        <Field label="Ort" htmlFor="t-c">
          <Input id="t-c" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
        </Field>
      </div>
      <SubmitButton pending={save.isPending}>Speichern</SubmitButton>
    </form>
  );
}

function Retention() {
  const q = useQuery({ queryKey: ["retention"], queryFn: () => api<S<"RetentionOut">>("/settings/retention") });
  const [f, setF] = useState<S<"RetentionOut"> | null>(null);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  const save = useAction(() => api("/settings/retention", { method: "PUT", body: f }), { success: "Löschfristen gespeichert.", invalidate: [["retention"]] });
  if (!f) return <LoadingState rows={3} />;
  const row = (k: keyof S<"RetentionOut">, label: string, hint: string) => (
    <Field label={label} htmlFor={`r-${k}`} hint={hint}>
      <Input id={`r-${k}`} type="number" value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} />
    </Field>
  );
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {row("conversation_days", "Unterhaltungen (Tage)", "Danach automatisch gelöscht")}
        {row("widget_days", "Website-Chat (Tage)", "Sitzungen und Nachrichten")}
        {row("retrieval_log_days", "Suchprotokoll (Tage)", "Anonyme Fragen für Analysen")}
        {row("audit_days", "Audit-Log (Tage)", "Mindestens 180 Tage")}
      </div>
      <p className="text-xs text-muted-foreground">Die Löschung läuft täglich um 2:15 Uhr.</p>
      <SubmitButton pending={save.isPending}>Speichern</SubmitButton>
    </form>
  );
}

function ApiKeys() {
  const q = useQuery({ queryKey: ["api-keys"], queryFn: () => api<S<"ApiKeyOut">[]>("/api-keys") });
  const [name, setName] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const create = useAction(() => api<S<"ApiKeyCreated">>("/api-keys", { method: "POST", body: { name } }), {
    invalidate: [["api-keys"]],
    onSuccess: (r) => {
      setSecret(r.secret);
      setName("");
    },
  });
  const revoke = useAction((id: string) => api(`/api-keys/${id}`, { method: "DELETE" }), { success: "Schlüssel widerrufen.", invalidate: [["api-keys"]] });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        API-Schlüssel erlauben nur <code>POST /api/v1/ask</code> mit den Berechtigungen der Person, die ihn erstellt hat.
      </p>
      {secret && (
        <div className="rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm">
          <p className="font-medium text-warning">Nur jetzt sichtbar, bitte sicher speichern:</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 truncate rounded bg-card px-2 py-1 font-mono text-xs">{secret}</code>
            <Button
              size="icon"
              variant="outline"
              aria-label="Kopieren"
              onClick={() => {
                void navigator.clipboard.writeText(secret);
                toast.success("Kopiert.");
              }}
            >
              <Copy />
            </Button>
          </div>
        </div>
      )}
      <FormDialog
        trigger={
          <Button variant="outline">
            <Plus /> Schlüssel erstellen
          </Button>
        }
        title="API-Schlüssel erstellen"
        submitLabel="Erstellen"
        pending={create.isPending}
        disabled={name.trim().length < 2}
        onSubmit={() => create.mutateAsync()}
      >
        <Field label="Bezeichnung" htmlFor="k-n">
          <Input id="k-n" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Intranet-Integration" />
        </Field>
      </FormDialog>
      <QueryView query={q} loading={<LoadingState rows={2} />} empty={<p className="text-sm text-muted-foreground">Keine Schlüssel.</p>}>
        {(keys) => (
          <ul className="divide-y rounded-xl border text-sm">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <KeyRound className="size-4 text-muted-foreground" aria-hidden />
                <span className="font-medium">{k.name}</span>
                <code className="text-xs text-muted-foreground">{k.prefix}…</code>
                <span className="text-xs text-muted-foreground">
                  {number(k.request_count)} Anfragen · zuletzt {fmtDateTime(k.last_used_at)}
                </span>
                {k.revoked_at ? (
                  <span className="ml-auto text-xs text-destructive">widerrufen</span>
                ) : (
                  <span className="ml-auto">
                    <ActionDialog
                      trigger={
                        <Button variant="ghost" size="sm" aria-label={`${k.name} widerrufen`}>
                          <Trash2 />
                        </Button>
                      }
                      title="Schlüssel widerrufen?"
                      description="Anwendungen mit diesem Schlüssel erhalten sofort keinen Zugriff mehr."
                      confirmLabel="Widerrufen"
                      destructive
                      onConfirm={() => revoke.mutateAsync(k.id)}
                    />
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </div>
  );
}

export default function Settings() {
  return (
    <>
      <PageHeader title="Einstellungen" description="Unternehmen, Löschfristen nach DSGVO und Programmzugriff." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Unternehmen">
          <TenantForm />
        </Panel>
        <Panel title="Löschfristen">
          <Retention />
        </Panel>
        <Panel title="API-Schlüssel" className="lg:col-span-2">
          <ApiKeys />
        </Panel>
      </div>
    </>
  );
}
