"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { ActionDialog, Field, FormDialog, useAction } from "@/components/app/form";
import { PageHeader, Panel } from "@/components/app/page";
import { EmptyState, LoadingState, QueryView } from "@/components/app/states";
import { useGroups } from "@/components/content/group-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type S } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

function Members({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["group", id], queryFn: () => api<S<"GroupDetail">>(`/groups/${id}`) });
  const remove = useAction((uid: string) => api(`/groups/${id}/members/${uid}`, { method: "DELETE" }), {
    success: "Mitglied entfernt. Die Berechtigung ist sofort entzogen.",
    invalidate: [["group", id], ["groups"]],
  });
  const del = useAction(() => api(`/groups/${id}`, { method: "DELETE" }), { success: "Gruppe gelöscht.", invalidate: [["groups"]] });
  if (q.isPending) return <LoadingState rows={4} />;
  const g = q.data;
  if (!g) return null;
  return (
    <Panel
      title={g.name}
      description={`${g.description || "Ohne Beschreibung"} · ${g.member_count} Mitglieder · ${g.collection_count} Sammlungen`}
      actions={
        <ActionDialog
          trigger={
            <Button variant="outline" size="sm">
              <Trash2 /> Gruppe löschen
            </Button>
          }
          title={`Gruppe „${g.name}“ löschen?`}
          description="Mitglieder verlieren sofort den Zugriff auf Sammlungen und Dokumente, die nur über diese Gruppe freigegeben waren."
          confirmLabel="Löschen"
          destructive
          pending={del.isPending}
          onConfirm={() => del.mutateAsync()}
        />
      }
      bodyClassName="p-0"
    >
      {g.members.length === 0 ? (
        <EmptyState className="m-5" title="Keine Mitglieder" hint="Mitglieder werden in der Benutzerverwaltung zugeordnet." />
      ) : (
        <ul className="max-h-[60dvh] divide-y overflow-y-auto scrollbar-thin">
          {g.members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {m.first_name} {m.last_name}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {ROLE_LABEL[m.role]} · {m.department}
                </span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => remove.mutate(m.id)} aria-label={`${m.first_name} ${m.last_name} entfernen`}>
                Entfernen
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function Groups() {
  const q = useGroups();
  const [sel, setSel] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", description: "" });
  const create = useAction(() => api("/groups", { method: "POST", body: f }), {
    success: "Gruppe angelegt.",
    invalidate: [["groups"]],
    onSuccess: () => setF({ name: "", description: "" }),
  });
  const current = sel ?? q.data?.[0]?.id ?? null;
  return (
    <>
      <PageHeader
        title="Gruppen"
        description="Gruppen sind der Schlüssel zu Inhalten: Sammlungen und Dokumente werden Gruppen freigegeben."
        actions={
          <FormDialog
            trigger={
              <Button>
                <Plus /> Neue Gruppe
              </Button>
            }
            title="Neue Gruppe"
            submitLabel="Anlegen"
            pending={create.isPending}
            disabled={f.name.trim().length < 2}
            onSubmit={() => create.mutateAsync()}
          >
            <Field label="Name" htmlFor="g-n" required>
              <Input id="g-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label="Beschreibung" htmlFor="g-d">
              <Input id="g-d" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
            </Field>
          </FormDialog>
        }
      />
      <QueryView query={q} empty={<EmptyState icon={Users} title="Noch keine Gruppen" />}>
        {(groups) => (
          <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
            <ul className="space-y-2">
              {groups.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => setSel(g.id)}
                    aria-current={current === g.id ? "true" : undefined}
                    className={cn(
                      "w-full rounded-xl border bg-card p-3 text-left shadow-[var(--shadow-card)] hover:border-primary/40",
                      current === g.id && "border-primary ring-1 ring-primary",
                    )}
                  >
                    <span className="block font-medium">{g.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {g.member_count} Mitglieder · {g.collection_count} Sammlungen
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {current && <Members key={current} id={current} />}
          </div>
        )}
      </QueryView>
    </>
  );
}
