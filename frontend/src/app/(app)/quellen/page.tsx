"use client";

import { useQuery } from "@tanstack/react-query";
import { Plug, Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Field, FormDialog, selectClass, useAction } from "@/components/app/form";
import { PageHeader, Panel, StatusBadge, ToneBadge } from "@/components/app/page";
import { EmptyState, LoadingState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type S } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { SYNC_STATUS } from "@/lib/labels";

type Connector = S<"ConnectorOut">;

function Runs({ c }: { c: Connector }) {
  const q = useQuery({ queryKey: ["connector-runs", c.id], queryFn: () => api<S<"SyncRunOut">[]>(`/connectors/${c.id}/runs`) });
  if (q.isPending) return <LoadingState rows={2} />;
  const runs = q.data ?? [];
  if (!runs.length) return <p className="text-sm text-muted-foreground">Noch nicht synchronisiert.</p>;
  return (
    <ul className="divide-y text-sm">
      {runs.slice(0, 6).map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
          <StatusBadge map={SYNC_STATUS} value={r.status} />
          <span className="tabular">
            +{r.added} neu · {r.updated} geändert · {r.unchanged} unverändert · −{r.removed} entfernt
          </span>
          <span className="ml-auto text-xs text-muted-foreground">{fmtDateTime(r.created_at)}</span>
        </li>
      ))}
    </ul>
  );
}

function CreateConnector({ collections }: { collections: S<"CollectionOut">[] }) {
  const [f, setF] = useState({ name: "SharePoint Intranet", collection_id: collections[0]?.id ?? "", site: "intranet/technik", schedule: "daily" });
  const create = useAction(() => api("/connectors", { method: "POST", body: f }), { success: "Quelle angelegt.", invalidate: [["connectors"]] });
  return (
    <FormDialog
      trigger={
        <Button>
          <Plus /> Quelle verbinden
        </Button>
      }
      title="SharePoint-Seite verbinden"
      description="Die Demo simuliert SharePoint: Seiten werden abgerufen, Änderungen erkannt und als Dokumente indexiert."
      submitLabel="Verbinden"
      pending={create.isPending}
      onSubmit={() => create.mutateAsync()}
    >
      <Field label="Name" htmlFor="cn-name">
        <Input id="cn-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <Field label="Website (Pfad)" htmlFor="cn-site">
        <Input id="cn-site" value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} />
      </Field>
      <Field label="Ziel-Sammlung" htmlFor="cn-col">
        <select id="cn-col" className={selectClass} value={f.collection_id} onChange={(e) => setF({ ...f, collection_id: e.target.value })}>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Zeitplan" htmlFor="cn-sched">
        <select id="cn-sched" className={selectClass} value={f.schedule} onChange={(e) => setF({ ...f, schedule: e.target.value })}>
          <option value="daily">Täglich um 5:00 Uhr</option>
          <option value="manual">Nur manuell</option>
        </select>
      </Field>
    </FormDialog>
  );
}

export default function Sources() {
  const q = useQuery({ queryKey: ["connectors"], queryFn: () => api<Connector[]>("/connectors") });
  const cols = useQuery({ queryKey: ["collections"], queryFn: () => api<S<"CollectionOut">[]>("/collections") });
  const sync = useAction((id: string) => api(`/connectors/${id}/sync`, { method: "POST" }), {
    success: (r) => {
      const x = r as S<"SyncRunOut">;
      return `Synchronisiert: ${x.added} neu, ${x.updated} geändert.`;
    },
    invalidate: [["connector-runs"], ["connectors"], ["documents"]],
  });
  const toggle = useAction((c: Connector) => api(`/connectors/${c.id}`, { method: "PATCH", body: { enabled: !c.enabled } }), {
    invalidate: [["connectors"]],
  });
  const colName = (id: string) => cols.data?.find((c) => c.id === id)?.name ?? "–";
  return (
    <>
      <PageHeader
        title="Quellen"
        description="Externe Systeme, aus denen Dokumente automatisch übernommen werden."
        actions={cols.data?.length ? <CreateConnector collections={cols.data} /> : null}
      />
      <QueryView query={q} empty={<EmptyState icon={Plug} title="Keine Quellen verbunden" />}>
        {(list) => (
          <div className="space-y-6">
            {list.map((c) => (
              <Panel
                key={c.id}
                title={
                  <span className="flex items-center gap-2">
                    {c.name}
                    <ToneBadge tone={c.enabled ? "success" : "neutral"}>{c.enabled ? "Aktiv" : "Pausiert"}</ToneBadge>
                  </span>
                }
                description={`${c.kind === "sharepoint" ? "SharePoint (simuliert)" : c.kind} · ${String(c.config.site ?? "")} → ${colName(c.collection_id)} · ${
                  c.schedule === "daily" ? "täglich 5:00 Uhr" : "manuell"
                } · zuletzt ${fmtDateTime(c.last_sync_at)}`}
                actions={
                  <>
                    <Button variant="outline" size="sm" onClick={() => toggle.mutate(c)}>
                      {c.enabled ? "Pausieren" : "Aktivieren"}
                    </Button>
                    <Button size="sm" onClick={() => sync.mutate(c.id)} disabled={sync.isPending || !c.enabled}>
                      <RefreshCw className={sync.isPending ? "animate-spin" : ""} /> Jetzt synchronisieren
                    </Button>
                  </>
                }
              >
                <Runs c={c} />
              </Panel>
            ))}
          </div>
        )}
      </QueryView>
    </>
  );
}
