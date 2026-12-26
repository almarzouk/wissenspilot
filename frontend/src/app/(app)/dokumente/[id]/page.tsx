"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, RefreshCw, ShieldCheck, Trash2, Upload } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ActionDialog, FormDialog, useAction } from "@/components/app/form";
import { KeyValues, PageHeader, Panel, StatusBadge, ToneBadge } from "@/components/app/page";
import { QueryView } from "@/components/app/states";
import { GroupPicker } from "@/components/content/group-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, fileUrl, type S } from "@/lib/api";
import { fmtDateTime, number } from "@/lib/format";
import { DOC_STATUS, MIME_LABEL } from "@/lib/labels";

type Detail = S<"DocumentDetail">;

function Permissions({ d }: { d: Detail }) {
  const [ids, setIds] = useState(d.permissions.map((g) => g.id));
  const save = useAction(() => api(`/documents/${d.id}/permissions`, { method: "PUT", body: { group_ids: ids } }), {
    success: "Berechtigungen gespeichert und sofort wirksam.",
    invalidate: [["document", d.id], ["documents"]],
  });
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <ShieldCheck /> Berechtigungen
        </Button>
      }
      title="Dokument enger freigeben"
      description="Ohne Auswahl gelten die Berechtigungen der Sammlung. Mit Auswahl dürfen nur Mitglieder dieser Gruppen das Dokument lesen."
      submitLabel="Speichern"
      pending={save.isPending}
      onSubmit={() => save.mutateAsync()}
    >
      <GroupPicker value={ids} onChange={setIds} legend="Nur diese Gruppen" />
    </FormDialog>
  );
}

function NewVersion({ d }: { d: Detail }) {
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const up = useAction(
    () => {
      const fd = new FormData();
      fd.set("file", file!);
      fd.set("note", note);
      return api(`/documents/${d.id}/versions`, { method: "POST", form: fd });
    },
    { success: "Neue Version hochgeladen, wird indexiert.", invalidate: [["document", d.id], ["documents"]] },
  );
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <Upload /> Neue Version
        </Button>
      }
      title="Neue Version hochladen"
      description="Die alte Version bleibt im Verlauf; Suche und Antworten nutzen danach nur die neue."
      submitLabel="Hochladen"
      pending={up.isPending}
      disabled={!file}
      onSubmit={() => up.mutateAsync()}
    >
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
          Datei auswählen
        </Button>
        <span className="truncate text-sm text-muted-foreground">{file?.name ?? "Keine Datei gewählt"}</span>
        <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Datei" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </div>
      <Input aria-label="Änderungsnotiz" placeholder="Änderungsnotiz (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
    </FormDialog>
  );
}

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const q = useQuery({
    queryKey: ["document", id],
    queryFn: () => api<Detail>(`/documents/${id}`),
    refetchInterval: (x) => (x.state.data && ["queued", "processing"].includes(x.state.data.status) ? 2000 : false),
  });
  const chunks = useQuery({
    queryKey: ["document", id, "chunks"],
    queryFn: () => api<S<"ChunkOut">[]>(`/documents/${id}/chunks`),
    enabled: q.data?.status === "ready",
  });
  const reindex = useAction(() => api(`/documents/${id}/reindex`, { method: "POST" }), {
    success: "Neu-Indexierung gestartet.",
    invalidate: [["document", id]],
  });
  const remove = useAction(() => api(`/documents/${id}`, { method: "DELETE" }), {
    success: "Dokument gelöscht.",
    invalidate: [["documents"], ["collections"]],
    onSuccess: () => router.replace("/dokumente"),
  });
  return (
    <QueryView query={q} isEmpty={() => false}>
      {(d) => (
        <>
          <PageHeader
            back={{ href: "/dokumente", label: "Dokumente" }}
            title={d.title}
            meta={
              <>
                <StatusBadge map={DOC_STATUS} value={d.status} />
                <ToneBadge tone="neutral">{MIME_LABEL[d.mime_type] ?? d.mime_type}</ToneBadge>
                <ToneBadge tone="neutral">v{d.current_version}</ToneBadge>
                {d.restricted && <ToneBadge tone="warning">Eingeschränkt freigegeben</ToneBadge>}
              </>
            }
            actions={
              <>
                <Button asChild variant="outline">
                  <a href={fileUrl(`/documents/${d.id}/file`)}>
                    <Download /> Original
                  </a>
                </Button>
                <Permissions d={d} />
                <NewVersion d={d} />
                <Button variant="outline" onClick={() => reindex.mutate()} disabled={reindex.isPending}>
                  <RefreshCw /> Neu indexieren
                </Button>
                <ActionDialog
                  trigger={
                    <Button variant="destructive">
                      <Trash2 /> Löschen
                    </Button>
                  }
                  title="Dokument löschen?"
                  description="Datei, alle Versionen und Abschnitte werden entfernt. Alte Antworten verweisen danach auf keine Quelle mehr."
                  confirmLabel="Endgültig löschen"
                  destructive
                  pending={remove.isPending}
                  onConfirm={() => remove.mutateAsync()}
                />
              </>
            }
          />
          {d.injection_flags > 0 && (
            <p className="mb-8 flex items-start gap-2 text-[16px] text-destructive" role="alert">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {d.injection_flags} Abschnitt(e) enthalten Formulierungen, die wie Anweisungen an eine KI aussehen. Sie werden nur als
              Daten an das Modell übergeben und sind unten markiert.
            </p>
          )}
          <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[1fr_340px]">
            <Panel title="Abschnitte im Index" description="So wird das Dokument für die Suche zerlegt (überschriftenbasiert, mit Überlappung).">
              {d.status !== "ready" ? (
                <p className="text-sm text-muted-foreground">
                  {d.status === "failed" ? "Indexierung fehlgeschlagen, siehe Fehlerprotokoll." : "Indexierung läuft …"}
                </p>
              ) : (
                <QueryView query={chunks}>
                  {(cs) => (
                    <ol className="divide-y">
                      {cs.map((c) => (
                        <li key={c.id} className="py-5 first:pt-1">
                          <p className="text-[14px] text-muted-foreground">
                            Abschnitt {c.ordinal + 1} · Seite {c.page}
                            {c.heading ? ` · ${c.heading}` : ""} · {c.token_count} Wörter
                            {c.flagged_injection && <span className="font-medium text-destructive"> · Injection-Verdacht</span>}
                          </p>
                          <p className="mt-1.5 text-[17px] leading-[1.7] whitespace-pre-wrap">
                            <span className={c.flagged_injection ? "wavy" : undefined}>{c.content}</span>
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </QueryView>
              )}
            </Panel>
            <div className="space-y-12">
              <Panel title="Details">
                <KeyValues
                  className="sm:grid-cols-1"
                  items={[
                    ["Datei", d.filename],
                    ["Sammlung", d.collection_name],
                    ["Seiten / Abschnitte", `${number(d.page_count)} / ${number(d.chunk_count)}`],
                    ["Sprache", d.language.toUpperCase()],
                    ["Geschwärzte Angaben", number(d.pii_redactions)],
                    ["Indexiert", fmtDateTime(d.indexed_at)],
                    [
                      "Lesbar für",
                      d.permissions.length
                        ? d.permissions.map((g) => g.name).join(", ")
                        : d.collection_visibility === "public"
                          ? "Alle (öffentliche Sammlung)"
                          : d.collection_groups.map((g) => g.name).join(", ") || "Niemand",
                    ],
                  ]}
                />
              </Panel>
              <Panel title="Versionen">
                <ul className="space-y-2 text-sm">
                  {d.versions.map((v) => (
                    <li key={v.id} className="flex justify-between gap-2">
                      <span>
                        v{v.version}
                        {v.note ? ` · ${v.note}` : ""}
                      </span>
                      <span className="text-muted-foreground tabular">{fmtDateTime(v.created_at)}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
              {d.errors.length > 0 && (
                <Panel title="Fehlerprotokoll">
                  <ul className="space-y-2 text-sm">
                    {d.errors.map((e, i) => (
                      <li key={i}>
                        <span className="font-medium">{e.stage}:</span> {e.message}
                        <span className="block text-[13px] text-muted-foreground">{fmtDateTime(e.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
            </div>
          </div>
        </>
      )}
    </QueryView>
  );
}
