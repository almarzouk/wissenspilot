"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { en } from "./en";

/** Deutsch zuerst, Englisch als zweite Sprache für Startseite, Anmeldung, Rahmen, Assistent und Übersicht.
 *  Inhalte der Wissensbasis bleiben deutsch. */
export type Locale = "de" | "en";
export type Translate = (s: string, vars?: Record<string, string | number>) => string;

const fill = (s: string, vars?: Record<string, string | number>) =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : s;

const Ctx = createContext<{
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: Translate;
}>({
  locale: "de",
  setLocale: () => undefined,
  t: fill,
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
  const t = useCallback<Translate>(
    (s, vars) => fill(locale === "en" ? (en[s] ?? s) : s, vars),
    [locale],
  );
  return (
    <Ctx.Provider value={{ locale, setLocale, t }}>{children}</Ctx.Provider>
  );
}

export const useI18n = () => useContext(Ctx);
