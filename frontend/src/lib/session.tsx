"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect } from "react";
import { api, ApiError, type S } from "./api";

export type Me = S<"MeOut">;
export type Role = "admin" | "redakteur" | "support" | "mitarbeiter";

export const meQueryKey = ["auth", "me"];

export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: () => api<Me>("/auth/me"),
    retry: (n, e) => !(e instanceof ApiError && e.status === 401) && n < 2,
    staleTime: 60_000,
  });
}

const SessionCtx = createContext<Me | null>(null);

export function useSession() {
  const me = useContext(SessionCtx);
  if (!me) throw new Error("useSession außerhalb einer angemeldeten Ansicht");
  return me;
}

export const fullName = (me: Me) =>
  `${me.user.first_name} ${me.user.last_name}`.trim();

/** Fähigkeiten spiegeln das Rollenmodell des Backends; die API prüft trotzdem jede Anfrage. */
export function useCan() {
  const me = useSession();
  const caps = new Set(me.capabilities ?? []);
  return (...cs: string[]) => cs.some((c) => caps.has(c));
}

/** Startseite je Rolle: Wer Wissen verwaltet, beginnt mit dem Überblick, alle anderen mit einer Frage.
 *  Die Redaktion landet nach der Anmeldung mit Passwort wie bisher im Assistenten. */
export const homeFor = (me: Me) => (me.user.role === "admin" || me.user.role === "support" ? "/uebersicht" : "/assistent");

/** Schützt den angemeldeten Bereich: ohne Sitzung → Login. */
export function SessionGate({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback: React.ReactNode;
}) {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const unauthorized = me.error instanceof ApiError && me.error.status === 401;

  useEffect(() => {
    if (unauthorized)
      router.replace(`/login?weiter=${encodeURIComponent(pathname)}`);
  }, [unauthorized, router, pathname]);

  if (!me.data) return <>{fallback}</>;
  return <SessionCtx.Provider value={me.data}>{children}</SessionCtx.Provider>;
}

export function useLogout() {
  const qc = useQueryClient();
  const router = useRouter();
  return async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    qc.clear();
    router.replace("/login");
  };
}
