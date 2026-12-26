"use client";

import { useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useAction } from "@/components/app/form";
import { PageHeader, StatusBadge } from "@/components/app/page";
import { EmptyState, LoadingState, QueryView } from "@/components/app/states";
import { FilterRow } from "@/components/dashboard/parts";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Choice, useUrlState } from "@/components/viz";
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
          <div className="flex flex-wrap items-start gap-x-6 gap-y-4 pb-6">
            <div className="min-w-0 flex-1 basis-80">
              <h2 className="text-[clamp(1.5rem,1.2rem+1.1vw,2.25rem)] leading-tight font-semibold tracking-[-0.04em]">{h.topic || "Anfrage aus dem Website-Chat"}</h2>
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                {h.contact_name || h.visitor_label}
                {h.contact_email ? ` · ${h.contact_email}` : ""} · {fmtDateTime(h.created_at)}
                {h.claimed_by_name ? ` · bei ${h.claimed_by_name}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge map={HANDOVER_STATUS} value={h.status} />
              {h.status === "open" && <Button onClick={() => claim.mutate()}>Übernehmen</Button>}
              {h.status !== "closed" && (
                <Button variant="outline" onClick={() => close.mutate()}>
                  Abschließen
                </Button>
              )}
              <Button variant="outline" onClick={() => article.mutate()} disabled={article.isPending}>
                Als Artikel
              </Button>
            </div>
          </div>
          {/* Gespräch als Protokoll: links wer, rechts was. Antworten von Menschen sind angestrichen. */}
          <ol className="flex-1 divide-y overflow-y-auto border-t scrollbar-thin">
            {h.messages.map((m) => (
              <li key={m.id} className="grid gap-x-6 gap-y-0.5 py-4 sm:grid-cols-[130px_minmax(0,1fr)]">
                <p className="text-[14px] leading-6 text-muted-foreground">
                  <span className="font-medium text-foreground">{SENDER[m.sender] ?? m.sender}</span> <span className="sm:block">{relative(m.created_at)}</span>
                </p>
                <p className={cn("text-[17px] leading-[1.65] whitespace-pre-wrap", m.sender === "visitor" && "font-medium", m.sender === "system" && "text-[15px] text-muted-foreground")}>
                  {m.sender === "agent" ? <span className="hl hl-lines">{m.content}</span> : m.content}
                </p>
              </li>
            ))}
          </ol>
          {h.status !== "closed" && (
            <form
              className="space-y-3 border-t-2 border-foreground pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) reply.mutate();
              }}
            >
              {canned.data && canned.data.length > 0 && (
                <div className="flex flex-wrap gap-x-4 gap-y-1" role="group" aria-label="Antwortvorlagen">
                  {canned.data.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setText(c.body)}
                      className="vz-swap"
                    >
                      {c.title}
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

const STATES = ["active", "open", "claimed", "closed"] as const;

function Inbox() {
  const sp = useSearchParams();
  const router = useRouter();
  const [status] = useUrlState("status", "active", STATES);
  const selected = sp.get("id");
  const q = useQuery({
    queryKey: ["inbox", status],
    queryFn: () => api<Handover[]>("/inbox", { query: { status } }),
    refetchInterval: 15_000,
  });
  const current = selected ?? q.data?.[0]?.id ?? null;
  return (
    <>
      <PageHeader
        title="Übergaben"
        description="Fragen aus dem Website-Chat, die der Assistent nicht lösen konnte oder bei denen Besucher einen Menschen wollten."
      />
      <FilterRow>
        <Choice
          label="Status"
          value={status}
          onChange={(next) => router.replace(next === "active" ? "/uebergaben" : `/uebergaben?status=${next}`, { scroll: false })}
          options={[
            { value: "active", label: "Offen und in Bearbeitung" },
            { value: "open", label: "Offen" },
            { value: "claimed", label: "In Bearbeitung" },
            { value: "closed", label: "Abgeschlossen" },
          ]}
        />
      </FilterRow>
      <div className="mt-6 grid gap-x-14 gap-y-10 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className={cn(selected && "max-lg:hidden", !q.data || q.data.length ? "border-t-2 border-foreground" : "lg:col-span-2")}>
          <QueryView query={q} loading={<LoadingState className="pt-4" />} empty={<EmptyState title="Keine Übergaben" hint="In diesem Status liegt gerade nichts." />}>
            {(items) => (
              <ul className="max-h-[70dvh] divide-y overflow-y-auto scrollbar-thin">
                {items.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => router.replace(`/uebergaben?${status === "active" ? "" : `status=${status}&`}id=${h.id}`, { scroll: false })}
                      aria-current={current === h.id ? "true" : undefined}
                      className="group w-full py-4 pl-[0.34em] text-left"
                    >
                      <span className={cn("text-[18px] leading-snug font-medium tracking-[-0.02em]", current === h.id ? "hl hl-lines -ml-[0.34em]" : "swipe")}>{h.topic || h.visitor_label}</span>
                      <span className="mt-1.5 line-clamp-2 text-[15px] text-muted-foreground">{h.last_message}</span>
                      <span className="mt-2 flex items-center gap-3 text-[14px] text-muted-foreground">
                        <StatusBadge map={HANDOVER_STATUS} value={h.status} />
                        {relative(h.last_message_at ?? h.created_at)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </div>
        {current && (
          <div className={cn("min-h-[50dvh] border-t-2 border-foreground pt-4", !selected && "max-lg:hidden")}>
            <button type="button" className="vz-swap mb-3 lg:hidden" onClick={() => router.replace(status === "active" ? "/uebergaben" : `/uebergaben?status=${status}`, { scroll: false })}>
              Alle Anfragen
            </button>
            <Thread key={current} id={current} />
          </div>
        )}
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
