"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUp, Headset, Sparkles } from "lucide-react";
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
    bottom.current?.scrollIntoView({ block: "end" });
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
  const accent = c?.accent_color ?? "#17603f";
  const lastBot = [...thread.messages].reverse().find((m) => m.sender === "bot");
  return (
    <div className="flex h-dvh flex-col bg-card text-sm">
      <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: accent }}>
        <span className="grid size-8 place-items-center rounded-full bg-white/20">
          <Sparkles className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-semibold">{c?.name ?? "Chat"}</h1>
          <p className="text-xs text-white/80">Antwortet aus unseren öffentlichen FAQ</p>
        </div>
      </header>
      <main className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {c && (
          <div className="rounded-2xl rounded-tl-md bg-secondary px-3 py-2">
            <p>{c.greeting}</p>
          </div>
        )}
        {thread.messages.map((m) => (
          <div key={m.id} className={cn("flex", m.sender === "visitor" ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[85%] rounded-2xl px-3 py-2",
                m.sender === "visitor" && "rounded-br-md text-white",
                m.sender === "bot" && "rounded-tl-md bg-secondary",
                m.sender === "agent" && "rounded-tl-md border-2 bg-card",
                m.sender === "system" && "bg-transparent px-0 text-xs text-muted-foreground italic",
              )}
              style={m.sender === "visitor" ? { background: accent } : m.sender === "agent" ? { borderColor: accent } : undefined}
            >
              {m.sender === "agent" && <p className="mb-0.5 text-[11px] font-semibold">Kundenservice</p>}
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.citations.length > 0 && (
                <ul className="mt-1.5 space-y-0.5 border-t pt-1.5 text-[11px] text-muted-foreground">
                  {m.citations.map((x, i) => (
                    <li key={i}>
                      [{String(x.marker)}] {String(x.title)}, S. {String(x.page)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
        {busy && <p className="text-xs text-muted-foreground">Antwort wird gesucht …</p>}
        {error && (
          <p role="alert" className="rounded-xl bg-destructive-soft px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}
        {c?.handover_enabled && !thread.handover_status && (lastBot ? !lastBot.answered || handoverForm : handoverForm) && (
          <form onSubmit={handover} className="space-y-2 rounded-2xl border p-3">
            <p className="font-medium">An den Kundenservice übergeben</p>
            <input
              aria-label="Ihr Name"
              placeholder="Ihr Name (optional)"
              className="w-full rounded-lg border px-2 py-1.5"
              value={contact.name}
              onChange={(e) => setContact({ ...contact, name: e.target.value })}
            />
            <input
              aria-label="E-Mail für Rückfragen"
              type="email"
              placeholder="E-Mail für Rückfragen (optional)"
              className="w-full rounded-lg border px-2 py-1.5"
              value={contact.email}
              onChange={(e) => setContact({ ...contact, email: e.target.value })}
            />
            <button type="submit" className="w-full rounded-lg px-3 py-1.5 font-medium text-white" style={{ background: accent }}>
              Mitarbeiter/in anfragen
            </button>
          </form>
        )}
        {thread.handover_status && thread.handover_status !== "closed" && (
          <p className="text-center text-xs text-muted-foreground">Ihre Anfrage liegt beim Kundenservice. Antworten erscheinen hier.</p>
        )}
        <div ref={bottom} />
      </main>
      <form onSubmit={send} className="border-t p-3">
        <div className="flex items-center gap-2 rounded-xl border px-2 focus-within:ring-2 focus-within:ring-ring">
          <label htmlFor="w-input" className="sr-only">
            Ihre Frage
          </label>
          <input
            id="w-input"
            value={input}
            maxLength={500}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ihre Frage …"
            className="h-10 flex-1 bg-transparent outline-none"
          />
          <button
            type="submit"
            disabled={input.trim().length < 2 || busy}
            aria-label="Senden"
            className="grid size-8 place-items-center rounded-lg text-white disabled:opacity-40"
            style={{ background: accent }}
          >
            <ArrowUp className="size-4" aria-hidden />
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>{c?.disclosure}</span>
          {c?.handover_enabled && !thread.handover_status && !handoverForm && (
            <button type="button" onClick={() => setHandoverForm(true)} className="inline-flex shrink-0 items-center gap-1 hover:underline">
              <Headset className="size-3" aria-hidden /> Mensch
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
