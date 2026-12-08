"use client";

import { useQuery } from "@tanstack/react-query";
import { BookPlus, CheckCheck, Hand, Headset, Send } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { FilterSelect } from "@/components/app/data-table";
import { useAction } from "@/components/app/form";
import { PageHeader, StatusBadge } from "@/components/app/page";
import { EmptyState, LoadingState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, type S } from "@/lib/api";
import { fmtDateTime, relative } from "@/lib/format";
import { HANDOVER_STATUS } from "@/lib/labels";
import { cn } from "@/lib/utils";

type Handover = S<"HandoverOut">;

const SENDER: Record<string, string> = { visitor: "Besucher/in", bot: "Assistent", agent: "Service", system: "System" };

function Thread({ id }: { id: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const q = useQuery({ queryKey: ["handover", id], queryFn: () => api<S<"HandoverDetail">>(`/handovers/${id}`), refetchInterval: 10_000 });
  const canned = useQuery({ queryKey: ["canned"], queryFn: () => api<S<"CannedOut">[]>("/canned-replies") });
  const inv = [["handover", id], ["inbox"]];
  const claim = useAction(() => api(`/handovers/${id}/claim`, { method: "POST" }), { success: "Übernommen.", invalidate: inv });
  const reply = useAction(() => api(`/handovers/${id}/reply`, { method: "POST", body: { content: text } }), {
    invalidate: inv,
    onSuccess: () => setText(""),
  });
  const close = useAction(() => api(`/handovers/${id}/close`, { method: "POST" }), { success: "Abgeschlossen.", invalidate: inv });
  const article = useAction(() => api<S<"ArticleOut">>(`/handovers/${id}/article`, { method: "POST" }), {
    success: "Artikelentwurf angelegt.",
    invalidate: [["articles"]],
    onSuccess: () => router.push("/artikel"),
  });
  return (
    <QueryView query={q} isEmpty={() => false}>
      {(h) => (
        <div className="flex h-full flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{h.topic || "Anfrage aus dem Website-Chat"}</p>
              <p className="text-xs text-muted-foreground">
                {h.contact_name || h.visitor_label}
                {h.contact_email ? ` · ${h.contact_email}` : ""} · {fmtDateTime(h.created_at)}
                {h.claimed_by_name ? ` · bei ${h.claimed_by_name}` : ""}
              </p>
            </div>
            <StatusBadge map={HANDOVER_STATUS} value={h.status} />
            {h.status === "open" && (
              <Button size="sm" onClick={() => claim.mutate()}>
                <Hand /> Übernehmen
              </Button>
            )}
            {h.status !== "closed" && (
              <Button size="sm" variant="outline" onClick={() => close.mutate()}>
                <CheckCheck /> Abschließen
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => article.mutate()} disabled={article.isPending}>
              <BookPlus /> Als Artikel
            </Button>
          </div>
          <ol className="flex-1 space-y-3 overflow-y-auto px-5 py-4 scrollbar-thin">
            {h.messages.map((m) => (
              <li key={m.id} className={cn("flex", m.sender === "visitor" ? "justify-start" : "justify-end")}>
                <div
                  className={cn(
                    "max-w-[80%] rounded-2xl px-3.5 py-2 text-sm",
                    m.sender === "visitor" && "bg-secondary",
                    m.sender === "bot" && "border bg-ai-soft/50",
                    m.sender === "agent" && "bg-primary text-primary-foreground",
                    m.sender === "system" && "bg-transparent text-xs text-muted-foreground italic",
                  )}
                >
                  <p className="mb-0.5 text-[11px] font-semibold opacity-70">
                    {SENDER[m.sender] ?? m.sender} · {relative(m.created_at)}
                  </p>
                  <p className="whitespace-pre-wrap">{m.content}</p>
                </div>
              </li>
            ))}
          </ol>
          {h.status !== "closed" && (
            <form
              className="space-y-2 border-t px-5 py-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) reply.mutate();
              }}
            >
              {canned.data && canned.data.length > 0 && (
                <div className="flex flex-wrap gap-1.5" aria-label="Antwortvorlagen">
                  {canned.data.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setText(c.body)}
                      className="rounded-full border px-2.5 py-0.5 text-xs hover:bg-accent"
                    >
                      {c.shortcut ? `/${c.shortcut}` : c.title}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <Textarea aria-label="Antwort" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Antwort an die Besucherin / den Besucher …" />
                <Button type="submit" disabled={!text.trim() || reply.isPending} aria-label="Antwort senden">
                  <Send />
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </QueryView>
  );
}

function Inbox() {
  const sp = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState("active");
  const selected = sp.get("id");
  const q = useQuery({
    queryKey: ["inbox", status],
    queryFn: () => api<Handover[]>("/inbox", { query: { status } }),
    refetchInterval: 15_000,
  });
  return (
    <>
      <PageHeader
        title="Übergaben"
        description="Fragen aus dem Website-Chat, die der Assistent nicht lösen konnte oder bei denen Besucher einen Menschen wollten."
        actions={
          <FilterSelect
            label="Status"
            emptyLabel="Alle"
            value={status === "all" ? "" : status}
            onChange={(v) => setStatus(v || "all")}
            options={[
              { value: "active", label: "Offen und in Bearbeitung" },
              { value: "open", label: "Offen" },
              { value: "claimed", label: "In Bearbeitung" },
              { value: "closed", label: "Abgeschlossen" },
            ]}
          />
        }
      />
      <div className="grid min-h-[60dvh] overflow-hidden rounded-2xl border bg-card shadow-[var(--shadow-card)] lg:grid-cols-[340px_1fr]">
        <div className="border-b lg:border-r lg:border-b-0">
          <QueryView query={q} loading={<LoadingState className="p-4" />} empty={<EmptyState className="m-4" icon={Headset} title="Keine Übergaben" />}>
            {(items) => (
              <ul className="max-h-[70dvh] divide-y overflow-y-auto scrollbar-thin">
                {items.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => router.replace(`/uebergaben?id=${h.id}`, { scroll: false })}
                      aria-current={selected === h.id ? "true" : undefined}
                      className={cn("w-full px-4 py-3 text-left hover:bg-accent/60", selected === h.id && "bg-primary-soft")}
                    >
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{h.topic || h.visitor_label}</span>
                        <StatusBadge map={HANDOVER_STATUS} value={h.status} />
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{h.last_message}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{relative(h.last_message_at ?? h.created_at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </div>
        <div className="min-h-[50dvh]">
          {selected ? (
            <Thread key={selected} id={selected} />
          ) : (
            <EmptyState className="m-6" icon={Headset} title="Übergabe auswählen" hint="Links eine Anfrage wählen, um den Verlauf zu sehen und zu antworten." />
          )}
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Inbox />
    </Suspense>
  );
}
