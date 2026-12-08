"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, FileUp, Upload } from "lucide-react";
import { Suspense, useRef, useState } from "react";
import { toast } from "sonner";
import {
  DataTable,
  FilterSelect,
  Pagination,
  SearchBox,
  Toolbar,
  useListParams,
  type Column,
} from "@/components/app/data-table";
import { Field, selectClass, toastError } from "@/components/app/form";
import { PageHeader, StatusBadge, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, totalPages, type Paged, type S } from "@/lib/api";
import { fmtDateTime, number } from "@/lib/format";
import { DOC_STATUS, MIME_LABEL } from "@/lib/labels";
import { useList } from "@/lib/queries";

type Doc = S<"DocumentOut">;

function UploadDialog({ collections, defaultCollection }: { collections: S<"CollectionOut">[]; defaultCollection: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [col, setCol] = useState(defaultCollection || collections[0]?.id || "");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !col) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("collection_id", col);
      if (title.trim()) fd.set("title", title.trim());
      const d = await api<Doc>("/documents", { method: "POST", form: fd });
      toast.success(`„${d.title}“ hochgeladen. Die Indexierung läuft im Hintergrund.`);
      qc.invalidateQueries({ queryKey: ["documents"] });
      qc.invalidateQueries({ queryKey: ["collections"] });
      setOpen(false);
      setFile(null);
      setTitle("");
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Upload /> Dokument hochladen
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Dokument hochladen</DialogTitle>
          <DialogDescription>PDF, Word (DOCX), HTML, Markdown oder Text bis 15 MB. Gleiche Dateien werden erkannt.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Sammlung" htmlFor="u-col" required>
            <select id="u-col" className={selectClass} value={col} onChange={(e) => setCol(e.target.value)}>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Titel" htmlFor="u-title" hint="Leer lassen, um den Dateinamen zu verwenden.">
            <Input id="u-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div
            className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) setFile(f);
            }}
          >
            <FileUp className="size-6 text-primary" aria-hidden />
            <p className="text-sm">{file ? file.name : "Datei hierher ziehen oder auswählen"}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
              Datei auswählen
            </Button>
            <input
              ref={input}
              type="file"
              className="sr-only"
              tabIndex={-1}
              aria-label="Datei auswählen"
              data-testid="upload-input"
              accept=".pdf,.docx,.html,.htm,.md,.txt"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={!file || !col || busy}>
              {busy ? "Wird hochgeladen …" : "Hochladen"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Documents() {
  const lp = useListParams();
  const query = {
    q: lp.get("q"),
    collection_id: lp.get("collection_id"),
    status: lp.get("status"),
    sort: lp.get("sort") || "-created_at",
    page: lp.page,
    per_page: 25,
  };
  const docs = useList<Doc>("documents", "/documents", query);
  const cols = useQuery({ queryKey: ["collections"], queryFn: () => api<S<"CollectionOut">[]>("/collections") });
  const stats = useQuery({
    queryKey: ["ingestion-stats"],
    queryFn: () => api<S<"IngestionStats">>("/ingestion/stats"),
    refetchInterval: (q) => ((q.state.data?.queued ?? 0) + (q.state.data?.processing ?? 0) > 0 ? 3000 : false),
  });
  const columns: Column<Doc>[] = [
    {
      key: "title",
      header: "Dokument",
      primary: true,
      cell: (d) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{d.title}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {d.filename} · {MIME_LABEL[d.mime_type] ?? d.mime_type}
            {d.source_kind === "sharepoint" ? " · SharePoint" : d.source_kind === "article" ? " · Artikel" : ""}
          </span>
        </span>
      ),
    },
    { key: "col", header: "Sammlung", cell: (d) => d.collection_name },
    {
      key: "status",
      header: "Status",
      cell: (d) => (
        <span className="flex flex-wrap items-center gap-1">
          <StatusBadge map={DOC_STATUS} value={d.status} />
          {d.restricted && <ToneBadge tone="warning">Eingeschränkt</ToneBadge>}
          {d.injection_flags > 0 && (
            <ToneBadge tone="danger">
              <AlertTriangle className="size-3" aria-hidden /> Verdacht
            </ToneBadge>
          )}
        </span>
      ),
    },
    { key: "chunks", header: "Abschnitte", align: "right", hideOnMobile: true, cell: (d) => <span className="tabular">{number(d.chunk_count)}</span> },
    { key: "v", header: "Version", align: "right", hideOnMobile: true, cell: (d) => <span className="tabular">v{d.current_version}</span> },
    { key: "updated", header: "Aktualisiert", hideOnMobile: true, cell: (d) => fmtDateTime(d.updated_at ?? d.created_at) },
  ];
  const s = stats.data;
  return (
    <>
      <PageHeader
        title="Dokumente"
        description="Hochgeladene und synchronisierte Dokumente mit Indexierungsstatus."
        actions={cols.data && cols.data.length > 0 ? <UploadDialog collections={cols.data} defaultCollection={query.collection_id} /> : null}
        meta={
          s && (
            <>
              <ToneBadge tone="success">{number(s.ready)} bereit</ToneBadge>
              {s.queued + s.processing > 0 && <ToneBadge tone="info">{s.queued + s.processing} in Arbeit</ToneBadge>}
              {s.failed > 0 && <ToneBadge tone="danger">{s.failed} fehlgeschlagen</ToneBadge>}
              <ToneBadge tone="neutral">{number(s.chunks)} Abschnitte im Index</ToneBadge>
            </>
          )
        }
      />
      <Toolbar>
        <SearchBox value={query.q} onChange={(v) => lp.set({ q: v })} placeholder="Titel oder Dateiname" />
        <FilterSelect
          label="Sammlung"
          value={query.collection_id}
          onChange={(v) => lp.set({ collection_id: v })}
          options={(cols.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
        />
        <FilterSelect
          label="Status"
          value={query.status}
          onChange={(v) => lp.set({ status: v })}
          options={Object.entries(DOC_STATUS).map(([value, x]) => ({ value, label: x.label }))}
        />
        <FilterSelect
          label="Sortierung"
          emptyLabel="Neueste zuerst"
          value={lp.get("sort")}
          onChange={(v) => lp.set({ sort: v })}
          options={[
            { value: "title", label: "Titel A–Z" },
            { value: "created_at", label: "Älteste zuerst" },
            { value: "-indexed_at", label: "Zuletzt indexiert" },
          ]}
        />
      </Toolbar>
      <QueryView query={docs} empty={<EmptyState title="Keine Dokumente" hint="Passen Sie die Filter an oder laden Sie ein Dokument hoch." />}>
        {(d: Paged<Doc>) => (
          <>
            <DataTable columns={columns} rows={d.items ?? []} rowKey={(r) => r.id} href={(r) => `/dokumente/${r.id}`} caption="Dokumente" />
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
      <Documents />
    </Suspense>
  );
}
