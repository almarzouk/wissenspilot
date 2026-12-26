"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage } from "@/components/app/form";
import { api } from "@/lib/api";
import { homeFor, meQueryKey, type Me } from "@/lib/session";

export interface DemoRole {
  role: "admin" | "redaktion" | "support" | "personal" | "vertrieb" | "kessling";
  label: string;
  who: string;
  text: string;
  /** Erste Seite nach dem Klick, wenn sie von der üblichen Startseite abweicht */
  start?: string;
}

export const DEMO_ROLES: readonly DemoRole[] = [
  { role: "admin", label: "Administration", who: "Sabine Hollmann, IT & Organisation", text: "Archiv, Fragen, Lücken, Kosten" },
  { role: "redaktion", label: "Wissensredaktion", who: "Jonas Peters, Qualitätsmanagement", text: "Dokumente, Rechte, Qualitätstests", start: "/uebersicht" },
  { role: "support", label: "Kundenservice", who: "Leonie Arslan, Service-Center", text: "Wartende Anfragen vom Website-Chat" },
  { role: "personal", label: "Personalabteilung", who: "Miriam Kaya, HR", text: "Liest auch vertrauliche Richtlinien" },
  { role: "vertrieb", label: "Vertrieb", who: "Tobias Wendt, Außendienst", text: "Gleiche Fragen, andere Rechte" },
  { role: "kessling", label: "Zweiter Mandant", who: "Kessling Logistik GmbH", text: "Eigene Daten, Budget verbraucht" },
];

export function useDemoLogin() {
  const router = useRouter();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function demoLogin(role: string) {
    setBusy(role);
    setError(null);
    try {
      const me = await api<Me>("/auth/demo", { method: "POST", body: { role } });
      qc.clear();
      qc.setQueryData(meQueryKey, me);
      router.replace(DEMO_ROLES.find((r) => r.role === role)?.start ?? homeFor(me));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }
  return { demoLogin, busy, error };
}
