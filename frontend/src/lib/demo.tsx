"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Building2, Headset, PenLine, ShieldCheck, TrendingUp, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage } from "@/components/app/form";
import { api } from "@/lib/api";
import { homeFor, meQueryKey, type Me } from "@/lib/session";

export const DEMO_ROLES = [
  {
    role: "admin",
    label: "Administration",
    who: "Sabine Hollmann, IT & Organisation",
    text: "Nutzer, Gruppen, Kosten, Analysen, Widget, Audit-Log",
    icon: ShieldCheck,
  },
  {
    role: "redaktion",
    label: "Wissensredaktion",
    who: "Jonas Peters, Qualitätsmanagement",
    text: "Dokumente, Sammlungen, Berechtigungen, Qualitätstests",
    icon: PenLine,
  },
  {
    role: "support",
    label: "Kundenservice",
    who: "Leonie Arslan, Service-Center",
    text: "Übergaben aus dem Website-Chat, Antwortvorlagen, Artikel",
    icon: Headset,
  },
  {
    role: "personal",
    label: "Personalabteilung",
    who: "Miriam Kaya, HR",
    text: "Sieht vertrauliche Personal-Richtlinien im Assistenten",
    icon: Users,
  },
  {
    role: "vertrieb",
    label: "Vertrieb",
    who: "Tobias Wendt, Außendienst",
    text: "Gleiche Fragen, aber ohne Zugriff auf Personal-Unterlagen",
    icon: TrendingUp,
  },
  {
    role: "kessling",
    label: "Zweiter Mandant",
    who: "Kessling Logistik GmbH",
    text: "Eigene Daten, Budget aufgebraucht: zeigt Mandantentrennung",
    icon: Building2,
  },
] as const;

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
      qc.setQueryData(meQueryKey, me);
      router.replace(homeFor());
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }
  return { demoLogin, busy, error };
}
