"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Square, ThumbsDown, ThumbsUp } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AiNotice } from "@/components/app/brand";
import { ActionDialog, errorMessage, toastError } from "@/components/app/form";
import { ErrorState, LoadingState } from "@/components/app/states";
import { DocumentSheet } from "@/components/archive/doc-sheet";
import type { Archive } from "@/components/archive/model";
import { Ribbons } from "@/components/archive/ribbons";
import { WallSearch } from "@/components/archive/stage";
import { ArchiveWall } from "@/components/archive/wall";
import { AnswerText } from "@/components/chat/answer-text";
import { SourcePreview } from "@/components/chat/preview";
import { SourceSheet, type Source } from "@/components/chat/source-sheet";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { api, streamSSE, type Paged, type S } from "@/lib/api";
import { relative } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

type Conversation = S<"ConversationOut">;
type Detail = S<"ConversationDetail">;
type Message = S<"MessageOut">;

interface LiveSource extends Source {
  chunk_id: string;
  document_id: string;
  collection: string;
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

function ConversationList({ active, onPick }: { active: string | null; onPick: (id: string | null) => void }) {
  const { t, locale } = useI18n();
  const q = useQuery({
    queryKey: ["conversations"],
    queryFn: () => api<Paged<Conversation>>("/conversations", { query: { per_page: 50 } }),
  });
  const items = q.data?.items ?? [];
  if (q.isPending) return <LoadingState rows={5} />;
  if (items.length === 0) return <p className="text-[17px] text-muted-foreground">{t("Noch keine Unterhaltungen.")}</p>;
  return (
    <ul className="divide-y">
      {items.map((c) => (
        <li key={c.id}>
          <button type="button" onClick={() => onPick(c.id)} aria-current={c.id === active ? "true" : undefined} className="group w-full py-3 text-left">
            <span className={cn("text-[17px] leading-snug font-medium", c.id === active ? "hl hl-lines" : "swipe")}>{c.title}</span>
            <span className="mt-1 block text-sm text-muted-foreground">
              {relative(c.last_message_at ?? c.created_at, locale)} · {c.message_count === 1 ? t("1 Nachricht") : t("{n} Nachrichten", { n: c.message_count })}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ Nachrichten */

function Feedback({ m, convId }: { m: Message; convId: string }) {
  const qc = useQueryClient();
  const { t } = useI18n();
  const [val, setVal] = useState<number | null>(m.feedback ?? null);
  async function rate(rating: 1 | -1) {
    try {
      await api(`/messages/${m.id}/feedback`, {
        method: "POST",
        body: { rating, reason: rating === 1 ? "hilfreich" : "" },
      });
      setVal(rating);
      toast.success(t("Danke für Ihre Rückmeldung."));
      qc.invalidateQueries({ queryKey: ["conversation", convId] });
    } catch (e) {
      toastError(e);
    }
  }
  return (
    <div className="-ml-3 flex items-center" role="group" aria-label={t("Antwort bewerten")}>
      <Button variant="ghost" size="icon" aria-pressed={val === 1} aria-label={t("Hilfreich")} className={cn(val === 1 && "bg-mark")} onClick={() => rate(1)}>
        <ThumbsUp />
      </Button>
      <Button variant="ghost" size="icon" aria-pressed={val === -1} aria-label={t("Nicht hilfreich")} className={cn(val === -1 && "bg-mark")} onClick={() => rate(-1)}>
        <ThumbsDown />
      </Button>
    </div>
  );
}

/** Eine Frage mit ihrer Antwort. Rechts liegen die Quellen, Markerstriche verbinden beide. */
function Exchange({
  id,
  question,
  answer,
  sources,
  failed,
  onOpen,
  footer,
  children,
}: {
  id: string;
  question: string;
  answer: string;
  sources: Source[];
  /** Keine Antwort: der Text steht ohne Anstrich unter der Rotstiftzeile */
  failed?: string;
  onOpen?: (marker: number) => void;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const known = useMemo(() => new Set(sources.map((s) => s.marker)), [sources]);
  return (
    <article ref={box} className="relative grid scroll-mt-6 content-start gap-x-24 gap-y-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
      <Ribbons box={box} active={active === null ? null : String(active)} pairs={sources.map((s) => ({ key: String(s.marker), from: `${id}-m${s.marker}`, to: `${id}-s${s.marker}` }))} />
      <div className="relative z-10 min-w-0">
        <h2 className="text-[clamp(1.5rem,1.2rem+1vw,2.125rem)] leading-tight font-semibold tracking-[-0.035em] text-pretty break-words whitespace-pre-wrap">{question}</h2>
        <div className="mt-5 text-[clamp(1.0625rem,1rem+0.3vw,1.25rem)] leading-[1.7] tracking-[-0.01em]">
          {failed && (
            <p className="mb-3 text-[1.1em] font-medium">
              <span className="wavy">{failed}</span>
            </p>
          )}
          {children}
          {answer && <AnswerText text={answer} available={known} ribbon={id} activeMarker={active} onHover={setActive} onMarker={onOpen} />}
        </div>
        {footer}
      </div>
      {sources.length > 0 && (
        <ul className="min-w-0 space-y-4 xl:pt-14 [&>li>*]:z-10">
          {sources.map((s) => (
            <SourceSheet key={s.marker} s={s} answer={answer} ribbon={id} active={active} onHover={setActive} onOpen={onOpen && (() => onOpen(s.marker))} />
          ))}
        </ul>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ Seite */

function Assistant() {
  const me = useSession();
  const { t, locale } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const convId = params.get("c");
  const [input, setInput] = useState("");
  const [live, setLive] = useState<Live | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const thread = useRef<HTMLDivElement>(null);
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
  // Je Antwort die Frage davor
  const exchanges = useMemo(
    () => messages.flatMap((m, i) => (m.role === "assistant" ? [{ m, question: messages.slice(0, i).findLast((x) => x.role === "user")?.content ?? "" }] : [])),
    [messages],
  );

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

  // Die neueste Frage steht oben, Antwort und Quellen folgen darunter
  useEffect(() => {
    thread.current?.querySelector("article:last-of-type")?.scrollIntoView({ block: "start" });
  }, [messages.length, live?.question]);

  function pick(id: string | null) {
    abort.current?.abort();
    setLive(null);
    setHistOpen(false);
    router.push(id ? `/assistent?c=${id}` : "/assistent");
    setTimeout(() => textarea.current?.focus(), 50);
  }

  async function send(question: string) {
    const q = question.trim();
    if (q.length < 2 || (live && !live.done)) return;
    setInput("");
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
      toast.success(t("Unterhaltung gelöscht."));
    } catch (e) {
      toastError(e);
    }
  }

  const streaming = !!live && !live.done;
  const suggestions = dash.data?.suggestions ?? [];
  const start = !convId && !live;
  const cited = live ? live.sources.filter((x) => live.text.includes(`[${x.marker}]`)) : [];

  const composer = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send(input);
      }}
    >
      <div className="flex items-end bg-white outline-offset-2 focus-within:outline-[2.5px] focus-within:outline-ring">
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
              void send(input);
            }
          }}
          placeholder={start ? t("Frage zu Richtlinien, Handbüchern oder Produkten …") : t("Weiterfragen …")}
          className={cn(
            "field-sizing-content max-h-44 min-w-0 flex-1 resize-none border-b-2 border-foreground bg-transparent px-4 outline-none placeholder:text-muted-foreground focus-visible:outline-none",
            start ? "min-h-16 py-4 text-[clamp(1.125rem,1rem+0.5vw,1.5rem)] leading-8 tracking-[-0.02em]" : "min-h-14 py-3.5 text-[18px] leading-7",
          )}
        />
        {streaming ? (
          <Button type="button" className="h-auto w-16 shrink-0 self-stretch rounded-none" onClick={() => abort.current?.abort()} aria-label={t("Stopp")}>
            <Square />
          </Button>
        ) : (
          <Button type="submit" className="h-auto w-16 shrink-0 self-stretch rounded-none" disabled={input.trim().length < 2} aria-label={t("Senden")}>
            <ArrowUp className="size-6" />
          </Button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <AiNotice />
        {dash.data && (
          <span className="text-[13px] text-muted-foreground">{t("Heute {n} von {m} Fragen", { n: dash.data.my_questions_today, m: dash.data.daily_limit })}</span>
        )}
      </div>
    </form>
  );

  return (
    <section aria-label={t("Unterhaltung")} className="flex h-[calc(100dvh-var(--banner-h)-4rem)] flex-col bg-desk lg:h-[calc(100dvh-var(--banner-h))]">
      <div className="flex shrink-0 items-center gap-x-5 px-5 pt-4 pb-2 lg:px-12">
        {!start && <h1 className="sr-only">{detail.data?.title || t("Unterhaltung")}</h1>}
        <span className="flex-1" />
        {!start && (
          <Button variant="link" className="px-0 text-foreground" onClick={() => pick(null)}>
            {t("Neue Frage")}
          </Button>
        )}
        <Sheet open={histOpen} onOpenChange={setHistOpen}>
          <SheetTrigger asChild>
            <Button variant="link" className="px-0 text-foreground">
              {t("Verlauf")}
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-full max-w-md overflow-y-auto px-7 pt-7 pb-10">
            <SheetTitle className="mb-3 text-[28px]">{t("Verlauf")}</SheetTitle>
            <ConversationList active={convId} onPick={pick} />
          </SheetContent>
        </Sheet>
        {convId && (
          <ActionDialog
            trigger={
              <Button variant="link" className="px-0 text-foreground">
                {t("Löschen")}
              </Button>
            }
            title={t("Unterhaltung löschen?")}
            description={t("Fragen, Antworten und Bewertungen dieser Unterhaltung verschwinden endgültig.")}
            confirmLabel={t("Endgültig löschen")}
            destructive
            onConfirm={removeConversation}
          />
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin motion-safe:scroll-smooth" aria-live="polite">
        {start ? (
          <Start name={me.user.first_name} suggestions={suggestions} onAsk={(q) => void send(q)}>
            {composer}
          </Start>
        ) : (
          <div ref={thread} className="mx-auto max-w-[1320px] space-y-16 px-5 pt-6 pb-16 lg:px-12 [&>article:last-of-type]:min-h-[calc(100dvh-24rem)] lg:[&>article:last-of-type]:min-h-[calc(100dvh-18rem)]">
            {convId && detail.isPending && <LoadingState rows={3} className="max-w-2xl" />}
            {convId && detail.isError && <ErrorState error={detail.error} onRetry={() => detail.refetch()} />}

            {exchanges.map(({ m, question }) => (
              <Exchange
                key={m.id}
                id={m.id}
                question={question}
                answer={m.content}
                sources={m.citations.map((c) => ({ marker: c.marker, title: c.document_title, page: c.page, quote: c.quote }))}
                failed={m.blocked_reason ? t("Limit erreicht") : m.answered ? undefined : t("Keine Antwort in freigegebenen Quellen")}
                onOpen={(n) => {
                  const c = m.citations.find((x) => x.marker === n);
                  if (c) setPreview(c.id);
                }}
                footer={
                  <div className="mt-4 flex items-center gap-4">
                    <Feedback m={m} convId={convId!} />
                    <span className="text-sm text-muted-foreground">{relative(m.created_at, locale)}</span>
                  </div>
                }
              />
            ))}

            {live && !(live.done && !live.error && exchanges.at(-1)?.question === live.question) && (
              <Exchange id="live" question={live.question} answer={live.error ? "" : live.text} sources={cited}>
                {live.error ? (
                  <p role="alert" className="text-destructive">
                    <span className="wavy">{live.error}</span>
                  </p>
                ) : (
                  !live.text && (
                    <p className="text-muted-foreground">
                      <span className="hl hl-draw [animation-duration:1.4s] [animation-iteration-count:infinite]">
                        {live.sources.length
                          ? t("{n} passende Stellen gefunden, die Antwort entsteht", { n: live.sources.length })
                          : t("Freigegebene Dokumente werden durchsucht")}
                      </span>
                    </p>
                  )
                )}
              </Exchange>
            )}
          </div>
        )}
      </div>

      {!start && (
        <div className="shrink-0 border-t-2 border-foreground bg-white">
          <div className="mx-auto max-w-[1320px] px-5 pt-3 pb-3 safe-bottom lg:px-12">
            {composer}
          </div>
        </div>
      )}
      <SourcePreview citationId={preview} onClose={() => setPreview(null)} />
    </section>
  );
}

/** Vor der ersten Frage: Schreibzeile, Beispielfragen und das Archiv, aus dem die Antworten kommen. */
function Start({ name, suggestions, onAsk, children }: { name: string; suggestions: string[]; onAsk: (q: string) => void; children: React.ReactNode }) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [doc, setDoc] = useState<string | null>(null);
  const [col, setCol] = useState<string | null>(null);
  const archive = useQuery({ queryKey: ["archive", 30], queryFn: () => api<Archive>("/dashboard/archive", { query: { days: 30 } }), refetchInterval: 60_000 });
  const data = archive.data;
  return (
    <div>
      <div className="mx-auto max-w-[1320px] px-5 pb-12 lg:px-12 lg:pt-2">
        <h1 className="display max-w-[12em] text-[clamp(2.5rem,1.4rem+4vw,5rem)]">{t("{name}, was möchten Sie wissen?", { name })}</h1>
        <div className="mt-8 max-w-4xl">{children}</div>
        {suggestions.length > 0 && (
          <ul className="mt-8 space-y-1.5 text-[clamp(1.125rem,1rem+0.6vw,1.5rem)] tracking-[-0.025em]">
            {suggestions.map((s) => (
              <li key={s}>
                <button type="button" onClick={() => onAsk(s)} className="group py-1 text-left">
                  <span className="swipe underline decoration-[1.5px] underline-offset-[6px]">{s}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="bg-white">
        <div className="mx-auto max-w-[1320px] px-5 pt-10 pb-16 lg:px-12">
          {data ? (
            <>
              <div className="mb-7 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <h2 className="display max-w-[18em] text-[clamp(1.5rem,1.2rem+1.2vw,2.25rem)]">
                  {t("Gesucht wird in {n} Dokumenten, die Sie lesen dürfen", { n: data.documents.length })}
                </h2>
                <WallSearch value={query} onChange={setQuery} />
              </div>
              <ArchiveWall data={data} readable={null} query={query} picked={col} onPickCollection={(id) => setCol(id === col ? null : id)} onPickDocument={setDoc} period={t("in {n} Tagen", { n: 30 })} />
              <DocumentSheet data={data} id={doc} days={30} onClose={() => setDoc(null)} />
            </>
          ) : (
            <LoadingState rows={6} />
          )}
        </div>
      </div>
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
