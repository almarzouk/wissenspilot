"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUp } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, type S } from "@/lib/api";
import { cn } from "@/lib/utils";

type Thread = S<"ThreadOut">;
const BASE = "/api/v1/public/widget";

async function call<T>(path: string, token: string | null, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { "X-Widget-Session": token } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const p = await res.json().catch(() => ({}));
    throw new ApiError({ ...p, status: res.status });
  }
  return res.json() as Promise<T>;
}

/** Öffentlicher Website-Chat, gedacht zum Einbetten per iframe. Antwortet nur aus öffentlichen Sammlungen. */
export default function WidgetPage() {
  const { key } = useParams<{ key: string }>();
  const cfg = useQuery({ queryKey: ["widget", key], queryFn: () => call<S<"WidgetPublic">>(`/${key}`, null), retry: false });
  const [token, setToken] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread>({ messages: [], handover_status: null });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [handoverForm, setHandoverForm] = useState(false);
  const [contact, setContact] = useState({ name: "", email: "" });
  const bottom = useRef<HTMLDivElement>(null);
  const storeKey = `wp_widget_${key}`;

  useEffect(() => {
    const t = sessionStorage.getItem(storeKey);
    if (t) {
      setToken(t);
      call<Thread>(`/${key}/messages`, t)
        .then(setThread)
        .catch(() => sessionStorage.removeItem(storeKey));
    }
  }, [key, storeKey]);
  useEffect(() => {
    // Nur im Chat scrollen: scrollIntoView würde auch die einbettende Website bewegen.
    const box = bottom.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [thread.messages.length, busy]);

  async function ensureSession() {
    if (token) return token;
    const s = await call<S<"SessionOut">>(`/${key}/sessions`, null, "POST", { page_url: document.referrer.slice(0, 500) });
    sessionStorage.setItem(storeKey, s.session_token);
    setToken(s.session_token);
    return s.session_token;
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const q = input.trim();
    if (q.length < 2 || busy) return;
    setBusy(true);
    setError(null);
    setInput("");
    setThread((t) => ({
      ...t,
      messages: [
        ...t.messages,
        { id: `tmp-${Date.now()}`, sender: "visitor", content: q, citations: [], answered: true, created_at: new Date().toISOString() },
      ],
    }));
    try {
      const tk = await ensureSession();
      setThread(await call<Thread>(`/${key}/messages`, tk, "POST", { question: q }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function handover(e: React.FormEvent) {
    e.preventDefault();
    try {
      const tk = await ensureSession();
      setThread(
        await call<Thread>(`/${key}/handover`, tk, "POST", { contact_name: contact.name, contact_email: contact.email || null }),
      );
      setHandoverForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fehler");
    }
  }

  if (cfg.isError)
    return <p className="p-6 text-sm text-muted-foreground">Dieser Chat ist nicht verfügbar.</p>;
  const c = cfg.data;
  const accent = c?.accent_color ?? "#0f1013";
  const lastBot = [...thread.messages].reverse().find((m) => m.sender === "bot");
  return (
    <div className="flex h-dvh flex-col bg-card text-[16px]">
      <header className="px-5 py-4 text-white" style={{ background: accent }}>
        <h1 className="truncate text-[22px] leading-tight font-semibold tracking-[-0.03em]">{c?.name ?? "Chat"}</h1>
        <p className="mt-0.5 text-[14px] text-white">Antwortet aus unseren öffentlichen FAQ</p>
      </header>
      <main className="flex-1 space-y-5 overflow-y-auto px-5 py-5" aria-live="polite">
        {c && (
          <p className="text-[18px] leading-snug">{c.greeting}</p>
        )}
        {thread.messages.map((m) => (
          <div key={m.id} className={cn(m.sender === "visitor" && "ml-10 bg-secondary px-4 py-2.5")}>
            {m.sender === "agent" && (
              <p className="mb-1 text-[14px] font-semibold">
                <span className="hl">Kundenservice</span>
              </p>
            )}
            <p className={cn("leading-relaxed whitespace-pre-wrap", m.sender === "visitor" && "font-medium", m.sender === "system" && "text-[14px] text-muted-foreground")}>
              {m.sender === "bot" && m.answered && m.citations.length > 0 ? <span className="hl hl-lines">{m.content}</span> : m.content}
            </p>
            {m.citations.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-[13px] text-muted-foreground">
                {m.citations.map((x, i) => (
                  <li key={i}>
                    [{String(x.marker)}] {String(x.title)}, Seite {String(x.page)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {busy && <p className="text-[15px] text-muted-foreground">Antwort wird gesucht …</p>}
        {error && (
          <p role="alert" className="text-[15px] text-destructive">
            {error}
          </p>
        )}
        {c?.handover_enabled && !thread.handover_status && (lastBot ? !lastBot.answered || handoverForm : handoverForm) && (
          <form onSubmit={handover} className="space-y-3 border-t-2 border-foreground pt-3">
            <p className="font-medium">An den Kundenservice übergeben</p>
            <input
              aria-label="Ihr Name"
              placeholder="Ihr Name (optional)"
              className="field h-11 w-full px-3"
              value={contact.name}
              onChange={(e) => setContact({ ...contact, name: e.target.value })}
            />
            <input
              aria-label="E-Mail für Rückfragen"
              type="email"
              placeholder="E-Mail für Rückfragen (optional)"
              className="field h-11 w-full px-3"
              value={contact.email}
              onChange={(e) => setContact({ ...contact, email: e.target.value })}
            />
            <button type="submit" className="min-h-11 w-full px-3 font-medium text-white" style={{ background: accent }}>
              Mitarbeiter/in anfragen
            </button>
          </form>
        )}
        {thread.handover_status && thread.handover_status !== "closed" && (
          <p className="text-[14px] text-muted-foreground">Ihre Anfrage liegt beim Kundenservice. Antworten erscheinen hier.</p>
        )}
        <div ref={bottom} />
      </main>
      <form onSubmit={send} className="border-t-2 border-foreground px-5 pt-1 pb-3">
        <div className="flex items-center gap-2 border-b focus-within:border-ring">
          <label htmlFor="w-input" className="sr-only">
            Ihre Frage
          </label>
          <input
            id="w-input"
            value={input}
            maxLength={500}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ihre Frage …"
            className="h-13 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
          />
          <button
            type="submit"
            disabled={input.trim().length < 2 || busy}
            aria-label="Senden"
            className="grid size-10 place-items-center text-white disabled:opacity-40"
            style={{ background: accent }}
          >
            <ArrowUp className="size-5" aria-hidden />
          </button>
        </div>
        <div className="mt-2 flex items-start justify-between gap-3 text-[12px] leading-snug text-muted-foreground">
          <span>{c?.disclosure}</span>
          {c?.handover_enabled && !thread.handover_status && !handoverForm && (
            <button type="button" onClick={() => setHandoverForm(true)} className="shrink-0 text-[14px] font-medium text-foreground underline decoration-[1.5px] underline-offset-4">
              Mit Menschen sprechen
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
