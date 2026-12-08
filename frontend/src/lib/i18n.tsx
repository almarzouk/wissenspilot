"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

/** Deutsch zuerst, Englisch als zweite Sprache für Navigation, Rahmen und Anmeldung.
 *  Inhalte der Wissensbasis bleiben deutsch. */
export type Locale = "de" | "en";

const en: Record<string, string> = {
  Assistent: "Assistant",
  Suche: "Search",
  Wissen: "Knowledge",
  Inhalte: "Content",
  Sammlungen: "Collections",
  Dokumente: "Documents",
  Quellen: "Sources",
  Qualität: "Quality",
  Kundenservice: "Customer service",
  Übergaben: "Handovers",
  Antwortvorlagen: "Canned replies",
  Artikel: "Articles",
  Auswertung: "Insights",
  Analysen: "Analytics",
  Kosten: "Costs",
  Verwaltung: "Administration",
  Benutzer: "Users",
  Gruppen: "Groups",
  "Website-Chat": "Website chat",
  "Audit-Log": "Audit log",
  Einstellungen: "Settings",
  Übersicht: "Overview",
  "Mein Profil": "My profile",
  Abmelden: "Sign out",
  Anmelden: "Sign in",
  "E-Mail": "Email",
  Passwort: "Password",
  "Demo ansehen": "Try the demo",
  "Demo-Umgebung, keine echten Daten": "Demo environment, no real data",
  "Demo-Konten sind schreibgeschützt": "Demo accounts are read-only",
  "Menü öffnen": "Open menu",
  Sprache: "Language",
  "Neue Unterhaltung": "New conversation",
  Verlauf: "History",
  "Frage stellen": "Ask a question",
  "Stellen Sie eine Frage zu internen Richtlinien, Handbüchern oder Produkten …":
    "Ask about internal policies, manuals or products …",
  Senden: "Send",
  Stopp: "Stop",
  "Vorschläge": "Suggestions",
  "Keine Antwort in freigegebenen Quellen": "No answer in your permitted sources",
  Quelle: "source",
  "Antworten stützen sich nur auf Dokumente, die für Sie freigegeben sind.":
    "Answers only use documents you are permitted to read.",
};

const Ctx = createContext<{
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (s: string) => string;
}>({
  locale: "de",
  setLocale: () => undefined,
  t: (s) => s,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("de");
  useEffect(() => {
    const saved = localStorage.getItem("wp_locale");
    if (saved === "en" || saved === "de") setLocaleState(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = useCallback((l: Locale) => {
    localStorage.setItem("wp_locale", l);
    setLocaleState(l);
  }, []);
  const t = useCallback(
    (s: string) => (locale === "en" ? (en[s] ?? s) : s),
    [locale],
  );
  return (
    <Ctx.Provider value={{ locale, setLocale, t }}>{children}</Ctx.Provider>
  );
}

export const useI18n = () => useContext(Ctx);
