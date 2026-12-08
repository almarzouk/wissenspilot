"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  BookOpen,
  FileText,
  History,
  Info,
  Lock,
  Plus,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AiNotice } from "@/components/app/brand";
import { errorMessage, toastError } from "@/components/app/form";
import { ErrorState, LoadingState } from "@/components/app/states";
import { AnswerText } from "@/components/chat/answer-text";
import { SourcePreview } from "@/components/chat/preview";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { api, streamSSE, type Paged, type S } from "@/lib/api";
import { relative } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

type Conversation = S<"ConversationOut">;
type Detail = S<"ConversationDetail">;
type Message = S<"MessageOut">;
type Citation = S<"CitationOut">;

interface LiveSource {
  marker: number;
  chunk_id: string;
  document_id: string;
  title: string;
  collection: string;
  page: number;
  heading: string;
  quote: string;
  score: number;
}

interface Live {
  question: string;
  text: string;
  sources: LiveSource[];
  done: boolean;
  error?: string;
}

/* ------------------------------------------------------------------ Verlauf */

function ConversationList({
  active,
  onPick,
}: {
  active: string | null;
  onPick: (id: string | null) => void;
}) {
  const { t } = useI18n();
  const q = useQuery({
    queryKey: ["conversations"],
    queryFn: () => api<Paged<Conversation>>("/conversations", { query: { per_page: 50 } }),
  });
  const items = q.data?.items ?? [];
  return (
    <div className="flex h-full flex-col">
      <Button onClick={() => onPick(null)} className="w-full justify-start">
        <Plus /> {t("Neue Unterhaltung")}
      </Button>
      <p className="mt-5 mb-2 px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {t("Verlauf")}
      </p>
      {q.isPending ? (
        <LoadingState rows={5} />
      ) : items.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">Noch keine Unterhaltungen.</p>
      ) : (
        <ul className="-mx-1 flex-1 space-y-0.5 overflow-y-auto pr-1 scrollbar-thin">
          {items.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onPick(c.id)}
                aria-current={c.id === active ? "true" : undefined}
                className={cn(
                  "w-full rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                  c.id === active ? "bg-primary-soft text-primary" : "hover:bg-accent",
                )}
              >
                <span className="line-clamp-2 font-medium">{c.title}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {relative(c.last_message_at ?? c.created_at)} · {c.message_count} Nachr.
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Quellen */

function SourceCard({
  marker,
  title,
  page,
  heading,
  quote,
  score,
  active,
  onOpen,
}: {
  marker: number;
  title: string;
  page: number;
  heading?: string;
  quote: string;
  score: number;
  active?: boolean;
  onOpen?: () => void;
}) {
  return (
    <li
      id={`quelle-${marker}`}
      className={cn(
        "rounded-xl border bg-card p-3 transition-colors",
        active && "border-primary ring-1 ring-primary",
      )}
    >
      <div className="flex items-start gap-2">
        <span className="grid size-5 shrink-0 place-items-center rounded-md bg-primary-soft text-[11px] font-semibold text-primary">
          {marker}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={title}>
            {title}
          </p>
          <p className="text-xs text-muted-foreground">
            Seite {page}
            {heading ? ` · ${heading}` : ""} · Relevanz {Math.round(score * 100)} %
          </p>
        </div>
      </div>
      <p className="mt-2 line-clamp-4 text-xs leading-relaxed text-muted-foreground">{quote}</p>
      {onOpen && (
        <Button variant="link" size="sm" className="mt-1 h-auto px-0" onClick={onOpen}>
          <BookOpen /> Fundstelle öffnen
        </Button>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ Nachrichten */

function Feedback({ m, convId }: { m: Message; convId: string }) {
  const qc = useQueryClient();
  const [val, setVal] = useState<number | null>(m.feedback ?? null);
  async function rate(rating: 1 | -1) {
    try {
      await api(`/messages/${m.id}/feedback`, {
        method: "POST",
        body: { rating, reason: rating === 1 ? "hilfreich" : "" },
      });
      setVal(rating);
      toast.success("Danke für Ihre Rückmeldung.");
      qc.invalidateQueries({ queryKey: ["conversation", convId] });
    } catch (e) {
      toastError(e);
    }
  }
  return (
    <div className="flex items-center gap-1" aria-label="Antwort bewerten">
      <Button
        variant="ghost"
        size="sm"
        aria-pressed={val === 1}
        aria-label="Hilfreich"
        className={cn(val === 1 && "text-success")}
        onClick={() => rate(1)}
      >
        <ThumbsUp />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-pressed={val === -1}
        aria-label="Nicht hilfreich"
        className={cn(val === -1 && "text-destructive")}
        onClick={() => rate(-1)}
      >
        <ThumbsDown />
      </Button>
    </div>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground whitespace-pre-wrap">
        {text}
      </p>
    </div>
  );
}

function AssistantBubble({
  children,
  footer,
  muted,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-ai-soft text-ai">
        <Sparkles className="size-4" aria-hidden />
      </span>
      <div
        className={cn(
          "min-w-0 flex-1 rounded-2xl rounded-tl-md border bg-card px-4 py-3 text-sm shadow-[var(--shadow-card)]",
          muted && "bg-muted/50",
        )}
      >
        {children}
        {footer}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Seite */

function Assistant() {
  const me = useSession();
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const convId = params.get("c");
  const [input, setInput] = useState("");
  const [live, setLive] = useState<Live | null>(null);
  const [selected, setSelected] = useState<string | null>(null); // message id whose sources are shown
  const [activeMarker, setActiveMarker] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

  const detail = useQuery({
    queryKey: ["conversation", convId],
    queryFn: () => api<Detail>(`/conversations/${convId}`),
    enabled: !!convId,
  });
  const dash = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<S<"Dashboard">>("/dashboard"),
  });

  const messages = useMemo(() => (convId ? (detail.data?.messages ?? []) : []), [convId, detail.data]);
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const shown = messages.find((m) => m.id === selected) ?? lastAssistant;

  // Frage aus einem Link übernehmen (?frage=…), z. B. von der Übersicht
  const preset = params.get("frage");
  const presetDone = useRef(false);
  useEffect(() => {
    if (preset && !convId && !presetDone.current) {
      presetDone.current = true;
      router.replace("/assistent");
      void send(preset);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages.length, live?.text, live?.question]);

  function pick(id: string | null) {
    abort.current?.abort();
    setLive(null);
    setSelected(null);
    setActiveMarker(null);
    setHistOpen(false);
    router.push(id ? `/assistent?c=${id}` : "/assistent");
    setTimeout(() => textarea.current?.focus(), 50);
  }

  async function send(question: string) {
    const q = question.trim();
    if (q.length < 2 || (live && !live.done)) return;
    setInput("");
    setSelected(null);
    setActiveMarker(null);
    let id = convId;
    try {
      if (!id) {
        const c = await api<Conversation>("/conversations", { method: "POST" });
        id = c.id;
        qc.setQueryData(["conversation", id], { ...c, messages: [] } satisfies Detail);
        router.replace(`/assistent?c=${id}`);
      }
    } catch (e) {
      toastError(e);
      setInput(q);
      return;
    }
    const state: Live = { question: q, text: "", sources: [], done: false };
    setLive({ ...state });
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      await streamSSE(
        `/conversations/${id}/messages`,
        { question: q },
        (event, data) => {
          const d = data as Record<string, unknown>;
          if (event === "sources") state.sources = (d.sources as LiveSource[]) ?? [];
          else if (event === "delta") state.text += String(d.text ?? "");
          else if (event === "error") state.error = String(d.message ?? "Fehler");
          else if (event === "done") state.done = true;
          setLive({ ...state });
        },
        ctrl.signal,
      );
    } catch (e) {
      if ((e as Error).name !== "AbortError") state.error = errorMessage(e);
    }
    state.done = true;
    setLive({ ...state });
    await qc.invalidateQueries({ queryKey: ["conversation", id] });
    qc.invalidateQueries({ queryKey: ["conversations"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    setLive((l) => (l && l.error ? l : null));
  }

  async function removeConversation() {
    if (!convId) return;
    try {
      await api(`/conversations/${convId}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["conversations"] });
      pick(null);
      toast.success("Unterhaltung gelöscht.");
    } catch (e) {
      toastError(e);
    }
  }

  function openMarker(m: Message, n: number) {
    setSelected(m.id);
    setActiveMarker(n);
    const c = m.citations.find((x) => x.marker === n);
    if (c) setPreview(c.id);
  }

  const streaming = !!live && !live.done;
  const used = (m: Message) => new Set(m.citations.map((c) => c.marker));
  const suggestions = dash.data?.suggestions ?? [];

  return (
    <div className="-mx-4 -my-6 grid h-[calc(100dvh-var(--banner-h)-3.5rem)] lg:-mx-8 lg:-my-8 lg:grid-cols-[260px_1fr] xl:grid-cols-[260px_1fr_340px]">
      {/* Verlauf */}
      <aside className="hidden border-r bg-card/60 p-4 lg:block" aria-label={t("Verlauf")}>
        <ConversationList active={convId} onPick={pick} />
      </aside>

      {/* Unterhaltung */}
      <section className="flex min-h-0 min-w-0 flex-col" aria-label="Unterhaltung">
        <div className="flex items-center gap-2 border-b px-4 py-2.5 lg:px-6">
          <Sheet open={histOpen} onOpenChange={setHistOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="lg:hidden">
                <History /> {t("Verlauf")}
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-80 p-4">
              <SheetHeader className="p-0">
                <SheetTitle>{t("Verlauf")}</SheetTitle>
              </SheetHeader>
              <div className="mt-4 h-[calc(100%-3rem)]">
                <ConversationList active={convId} onPick={pick} />
              </div>
            </SheetContent>
          </Sheet>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">
            {convId ? (detail.data?.title ?? "Unterhaltung") : t("Neue Unterhaltung")}
          </h1>
          <span className="hidden items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground sm:inline-flex">
            <Lock className="size-3" aria-hidden /> {me.groups.length} Gruppen
          </span>
          {convId && (
            <Button variant="ghost" size="sm" onClick={removeConversation} aria-label="Unterhaltung löschen">
              <Trash2 />
            </Button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 scrollbar-thin lg:px-6" aria-live="polite">
          <div className="mx-auto max-w-3xl space-y-5">
            {!convId && !live && (
              <div className="py-8 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-ai-soft text-ai">
                  <Sparkles className="size-6" aria-hidden />
                </span>
                <h2 className="mt-4 text-xl font-semibold tracking-tight">
                  Hallo {me.user.first_name}, was möchten Sie wissen?
                </h2>
                <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
                  {t("Antworten stützen sich nur auf Dokumente, die für Sie freigegeben sind.")} Jede
                  Aussage ist mit einer nummerierten Quelle belegt.
                </p>
                {suggestions.length > 0 && (
                  <div className="mt-6 grid gap-2 sm:grid-cols-3">
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => send(s)}
                        className="rounded-xl border bg-card p-3 text-left text-sm shadow-[var(--shadow-card)] transition-colors hover:border-primary/40"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {convId && detail.isPending && <LoadingState rows={3} />}
            {convId && detail.isError && <ErrorState error={detail.error} onRetry={() => detail.refetch()} />}

            {messages.map((m) =>
              m.role === "user" ? (
                <UserBubble key={m.id} text={m.content} />
              ) : (
                <AssistantBubble
                  key={m.id}
                  muted={!m.answered}
                  footer={
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-2">
                      {m.citations.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelected(m.id)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-accent",
                            shown?.id === m.id ? "text-primary" : "text-muted-foreground",
                          )}
                        >
                          <FileText className="size-3.5" aria-hidden /> {m.citations.length} {m.citations.length === 1 ? t("Quelle") : t("Quellen")}
                        </button>
                      )}
                      <span className="text-xs text-muted-foreground">{relative(m.created_at)}</span>
                      <span className="ml-auto">
                        <Feedback m={m} convId={convId!} />
                      </span>
                    </div>
                  }
                >
                  {m.blocked_reason && (
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-warning">
                      <Info className="size-3.5" aria-hidden /> Limit erreicht
                    </p>
                  )}
                  {!m.answered && !m.blocked_reason && (
                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                      {t("Keine Antwort in freigegebenen Quellen")}
                    </p>
                  )}
                  <AnswerText
                    text={m.content}
                    available={used(m)}
                    activeMarker={shown?.id === m.id ? activeMarker : null}
                    onMarker={(n) => openMarker(m, n)}
                  />
                  {/* Quellen auf kleinen Bildschirmen direkt unter der Antwort */}
                  {m.citations.length > 0 && (
                    <ul className="mt-3 space-y-1 xl:hidden">
                      {m.citations.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => setPreview(c.id)}
                            className="flex w-full items-center gap-2 rounded-lg bg-muted/60 px-2 py-1.5 text-left text-xs hover:bg-accent"
                          >
                            <span className="grid size-4 place-items-center rounded bg-primary-soft text-[10px] font-semibold text-primary">
                              {c.marker}
                            </span>
                            <span className="truncate">{c.document_title}</span>
                            <span className="ml-auto shrink-0 text-muted-foreground">S. {c.page}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </AssistantBubble>
              ),
            )}

            {live && (
              <>
                {!messages.some((m) => m.role === "user" && m.content === live.question && live.done) && (
                  <UserBubble text={live.question} />
                )}
                <AssistantBubble>
                  {live.error ? (
                    <p role="alert" className="text-destructive">
                      {live.error}
                    </p>
                  ) : live.text ? (
                    <AnswerText text={live.text} />
                  ) : (
                    <p className="flex items-center gap-2 text-muted-foreground">
                      <span className="inline-flex gap-1" aria-hidden>
                        <span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.3s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.15s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-current" />
                      </span>
                      {live.sources.length
                        ? `${live.sources.length} passende Stellen gefunden, Antwort wird formuliert …`
                        : "Freigegebene Dokumente werden durchsucht …"}
                    </p>
                  )}
                </AssistantBubble>
              </>
            )}
            <div ref={bottom} />
          </div>
        </div>

        <form
          className="border-t bg-background px-4 py-3 lg:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2 rounded-2xl border bg-card p-2 shadow-[var(--shadow-card)] focus-within:ring-2 focus-within:ring-ring">
              <label htmlFor="frage" className="sr-only">
                {t("Frage stellen")}
              </label>
              <textarea
                id="frage"
                ref={textarea}
                rows={1}
                value={input}
                maxLength={1000}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(input);
                  }
                }}
                placeholder={t("Stellen Sie eine Frage zu internen Richtlinien, Handbüchern oder Produkten …")}
                className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none"
              />
              {streaming ? (
                <Button type="button" variant="outline" size="icon" onClick={() => abort.current?.abort()} aria-label={t("Stopp")}>
                  <Square />
                </Button>
              ) : (
                <Button type="submit" size="icon" disabled={input.trim().length < 2} aria-label={t("Senden")}>
                  <ArrowUp />
                </Button>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <AiNotice />
              {dash.data && (
                <span className="text-xs text-muted-foreground tabular">
                  Heute {dash.data.my_questions_today} / {dash.data.daily_limit} Fragen
                </span>
              )}
            </div>
          </div>
        </form>
      </section>

      {/* Quellen */}
      <aside className="hidden min-h-0 overflow-y-auto border-l bg-card/60 p-4 scrollbar-thin xl:block" aria-label="Quellen">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <FileText className="size-4 text-primary" aria-hidden /> Quellen
        </h2>
        {live && !live.done && live.sources.length > 0 ? (
          <ul className="space-y-2">
            {live.sources.map((s) => (
              <SourceCard key={s.chunk_id} {...s} />
            ))}
          </ul>
        ) : shown && shown.citations.length > 0 ? (
          <ul className="space-y-2">
            {shown.citations.map((c: Citation) => (
              <SourceCard
                key={c.id}
                marker={c.marker}
                title={c.document_title}
                page={c.page}
                quote={c.quote}
                score={c.score}
                active={activeMarker === c.marker && shown.id === (selected ?? shown.id)}
                onOpen={() => {
                  setActiveMarker(c.marker);
                  setPreview(c.id);
                }}
              />
            ))}
          </ul>
        ) : (
          <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            Hier erscheinen die Fundstellen zur Antwort. Klicken Sie auf eine Nummer im Text, um die
            Passage im Originaldokument zu sehen.
            <p className="mt-3">
              <Link href="/suche" className="text-primary hover:underline">
                Zur Volltextsuche
              </Link>
            </p>
          </div>
        )}
      </aside>

      <SourcePreview citationId={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

export default function AssistantPage() {
  return (
    <Suspense>
      <Assistant />
    </Suspense>
  );
}
