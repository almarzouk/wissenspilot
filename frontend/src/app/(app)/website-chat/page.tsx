"use client";

import { useQuery } from "@tanstack/react-query";
import { Code2, ExternalLink, MessageCircle, Pencil } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field, FormDialog, useAction } from "@/components/app/form";
import { KeyValues, PageHeader, Panel, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, type S } from "@/lib/api";
import { number } from "@/lib/format";

type Widget = S<"WidgetOut">;

function Edit({ w }: { w: Widget }) {
  const [f, setF] = useState({
    name: w.name,
    greeting: w.greeting,
    accent_color: w.accent_color,
    allowed_origins: w.allowed_origins.join("\n"),
    rate_per_minute: w.rate_per_minute,
    daily_message_cap: w.daily_message_cap,
    handover_enabled: w.handover_enabled,
    enabled: w.enabled,
  });
  const save = useAction(
    () =>
      api(`/widgets/${w.id}`, {
        method: "PATCH",
        body: { ...f, allowed_origins: f.allowed_origins.split(/\s+/).filter(Boolean) },
      }),
    { success: "Widget gespeichert.", invalidate: [["widgets"]] },
  );
  return (
    <FormDialog
      wide
      trigger={
        <Button variant="outline" size="sm">
          <Pencil /> Bearbeiten
        </Button>
      }
      title="Website-Chat einstellen"
      submitLabel="Speichern"
      pending={save.isPending}
      onSubmit={() => save.mutateAsync()}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="w-n">
          <Input id="w-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Akzentfarbe" htmlFor="w-c">
          <Input id="w-c" type="color" value={f.accent_color} onChange={(e) => setF({ ...f, accent_color: e.target.value })} />
        </Field>
      </div>
      <Field label="Begrüßung" htmlFor="w-g">
        <Textarea id="w-g" rows={2} value={f.greeting} onChange={(e) => setF({ ...f, greeting: e.target.value })} />
      </Field>
      <Field label="Erlaubte Websites (eine pro Zeile)" htmlFor="w-o" hint="Leer = nur die eigene Demo-Seite.">
        <Textarea id="w-o" rows={2} value={f.allowed_origins} onChange={(e) => setF({ ...f, allowed_origins: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nachrichten pro Minute und Besucher" htmlFor="w-r">
          <Input id="w-r" type="number" value={f.rate_per_minute} onChange={(e) => setF({ ...f, rate_per_minute: Number(e.target.value) })} />
        </Field>
        <Field label="Nachrichten pro Tag (gesamt)" htmlFor="w-d">
          <Input id="w-d" type="number" value={f.daily_message_cap} onChange={(e) => setF({ ...f, daily_message_cap: Number(e.target.value) })} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={f.handover_enabled} onChange={(e) => setF({ ...f, handover_enabled: e.target.checked })} />
        Übergabe an den Kundenservice anbieten
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />
        Widget aktiv
      </label>
    </FormDialog>
  );
}

export default function WidgetAdmin() {
  const q = useQuery({ queryKey: ["widgets"], queryFn: () => api<Widget[]>("/widgets") });
  return (
    <>
      <PageHeader
        title="Website-Chat"
        description="Ein Chat-Widget für die öffentliche Website. Es antwortet nur aus öffentlichen Sammlungen und kann an den Kundenservice übergeben."
      />
      <QueryView query={q} empty={<EmptyState icon={MessageCircle} title="Kein Widget eingerichtet" />}>
        {(list) => (
          <div className="space-y-6">
            {list.map((w) => {
              const snippet = `<iframe src="${typeof window !== "undefined" ? window.location.origin : ""}/widget/${w.public_key}" title="${w.name}" style="width:380px;height:560px;border:0"></iframe>`;
              return (
                <Panel
                  key={w.id}
                  title={
                    <span className="flex items-center gap-2">
                      <span className="size-3 rounded-full" style={{ background: w.accent_color }} aria-hidden />
                      {w.name} <ToneBadge tone={w.enabled ? "success" : "neutral"}>{w.enabled ? "Aktiv" : "Aus"}</ToneBadge>
                    </span>
                  }
                  actions={
                    <>
                      <Button asChild variant="outline" size="sm">
                        <Link href="/widget-demo" target="_blank">
                          <ExternalLink /> Vorschau
                        </Link>
                      </Button>
                      <Edit w={w} />
                    </>
                  }
                >
                  <div className="grid gap-6 lg:grid-cols-2">
                    <KeyValues
                      items={[
                        ["Sitzungen (30 Tage)", number(w.sessions_30d)],
                        ["Nachrichten heute", `${number(w.messages_today)} / ${number(w.daily_message_cap)}`],
                        ["Offene Übergaben", number(w.open_handovers)],
                        ["Limit", `${w.rate_per_minute} pro Minute`],
                        ["Begrüßung", w.greeting],
                        ["Erlaubte Websites", w.allowed_origins.join(", ") || "nur Demo-Seite"],
                      ]}
                    />
                    <div>
                      <p className="mb-2 flex items-center gap-2 text-sm font-medium">
                        <Code2 className="size-4" aria-hidden /> Einbettung
                      </p>
                      <pre tabIndex={0} aria-label="Einbettungscode" className="overflow-x-auto rounded-xl bg-sidebar p-3 text-xs text-sidebar-foreground">{snippet}</pre>
                    </div>
                  </div>
                </Panel>
              );
            })}
          </div>
        )}
      </QueryView>
    </>
  );
}
