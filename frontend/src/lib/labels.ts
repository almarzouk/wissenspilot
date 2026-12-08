export type Tone =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "danger"
  | "primary"
  | "promo"
  | "ai";
type Map = Record<string, { label: string; tone: Tone }>;

export const ROLE_LABEL: Record<string, string> = {
  admin: "Administration",
  redakteur: "Redaktion",
  support: "Kundenservice",
  mitarbeiter: "Mitarbeiter/in",
};

export const DOC_STATUS: Map = {
  queued: { label: "In Warteschlange", tone: "neutral" },
  processing: { label: "Wird indexiert", tone: "info" },
  ready: { label: "Bereit", tone: "success" },
  failed: { label: "Fehlgeschlagen", tone: "danger" },
};

export const HANDOVER_STATUS: Map = {
  open: { label: "Offen", tone: "warning" },
  claimed: { label: "In Bearbeitung", tone: "info" },
  closed: { label: "Abgeschlossen", tone: "neutral" },
};

export const ARTICLE_STATUS: Map = {
  draft: { label: "Entwurf", tone: "neutral" },
  published: { label: "Veröffentlicht", tone: "success" },
};

export const CONFIG_STATUS: Map = {
  active: { label: "Aktiv", tone: "success" },
  draft: { label: "Entwurf", tone: "neutral" },
  evaluating: { label: "Wird getestet", tone: "info" },
  rejected: { label: "Abgelehnt", tone: "danger" },
  retired: { label: "Abgelöst", tone: "neutral" },
};

export const RUN_STATUS: Map = {
  queued: { label: "Wartet", tone: "neutral" },
  running: { label: "Läuft", tone: "info" },
  done: { label: "Fertig", tone: "success" },
  failed: { label: "Fehlgeschlagen", tone: "danger" },
};

export const SYNC_STATUS: Map = {
  running: { label: "Läuft", tone: "info" },
  done: { label: "Fertig", tone: "success" },
  ok: { label: "Fertig", tone: "success" },
  failed: { label: "Fehler", tone: "danger" },
};

export const MIME_LABEL: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "text/html": "HTML",
  "text/markdown": "Markdown",
  "text/plain": "Text",
};

export const FEEDBACK_REASON: Record<string, string> = {
  falsch: "Inhaltlich falsch",
  unvollstaendig: "Unvollständig",
  quelle_fehlt: "Quelle fehlt",
  veraltet: "Veraltet",
  hilfreich: "Hilfreich",
  "": "Ohne Angabe",
};

export const TASK_LABEL: Record<string, string> = {
  answer: "Antworten im Assistenten",
  widget: "Website-Chat",
};
