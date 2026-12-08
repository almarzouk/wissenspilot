"use client";

import { ScrollText } from "lucide-react";
import { Suspense } from "react";
import { DataTable, FilterSelect, Pagination, SearchBox, Toolbar, useListParams, type Column } from "@/components/app/data-table";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { totalPages, type S } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useList } from "@/lib/queries";

type Row = S<"AuditOut">;

const ACTIONS = [
  "api_key.created",
  "api_key.revoked",
  "article.drafted",
  "article.published",
  "auth.login",
  "auth.password_changed",
  "budget.updated",
  "collection.created",
  "collection.deleted",
  "collection.permissions_set",
  "collection.updated",
  "config.activated",
  "config.proposed",
  "connector.created",
  "connector.synced",
  "document.deleted",
  "document.permissions_set",
  "document.uploaded",
  "document.version_added",
  "eval.run_started",
  "group.created",
  "group.deleted",
  "group.member_removed",
  "group.updated",
  "handover.claimed",
  "handover.closed",
  "privacy.conversations_deleted",
  "privacy.export",
  "retention.updated",
  "tenant.updated",
  "user.created",
  "user.password_reset",
  "user.updated",
  "widget.updated",
];

function details(d: Record<string, unknown>) {
  return Object.entries(d)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

function Audit() {
  const lp = useListParams();
  const query = { q: lp.get("q"), action: lp.get("action"), page: lp.page, per_page: 30 };
  const q = useList<Row>("audit", "/audit", query);
  const cols: Column<Row>[] = [
    { key: "t", header: "Zeitpunkt", cell: (r) => <span className="whitespace-nowrap tabular">{fmtDateTime(r.created_at)}</span> },
    { key: "a", header: "Aktion", primary: true, cell: (r) => <code className="text-xs">{r.action}</code> },
    { key: "w", header: "Wer", cell: (r) => r.actor_label },
    {
      key: "o",
      header: "Objekt",
      cell: (r) => (
        <span>
          <span className="block">{r.target_label}</span>
          <span className="block text-xs text-muted-foreground">{details(r.details as Record<string, unknown>)}</span>
        </span>
      ),
    },
    { key: "ip", header: "IP (gekürzt)", hideOnMobile: true, cell: (r) => <span className="text-xs text-muted-foreground tabular">{r.ip_masked || "–"}</span> },
  ];
  return (
    <>
      <PageHeader title="Audit-Log" description="Unveränderliches Protokoll sicherheitsrelevanter Aktionen. IP-Adressen werden nur gekürzt gespeichert." />
      <Toolbar>
        <SearchBox value={query.q} onChange={(v) => lp.set({ q: v })} placeholder="Person oder Objekt" />
        <FilterSelect label="Aktion" value={query.action} onChange={(v) => lp.set({ action: v })} options={ACTIONS.map((a) => ({ value: a, label: a }))} />
      </Toolbar>
      <QueryView query={q} empty={<EmptyState icon={ScrollText} title="Keine Einträge" />}>
        {(d) => (
          <>
            <DataTable columns={cols} rows={d.items ?? []} rowKey={(r) => r.id} caption="Audit-Log" dense />
            <Pagination page={lp.page} total={d.total} totalPages={totalPages(d)} onPage={(p) => lp.set({ page: p }, false)} />
          </>
        )}
      </QueryView>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Audit />
    </Suspense>
  );
}
