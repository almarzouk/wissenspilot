"use client";

import { StaffShell, type NavItem } from "@/components/app/staff-shell";
import { LoadingState } from "@/components/app/states";
import { homeFor, SessionGate, useSession } from "@/lib/session";

function Shell({ children }: { children: React.ReactNode }) {
  const me = useSession();
  const caps = new Set(me.capabilities);
  const items: (NavItem & { cap?: string })[] = [
    { href: "/uebersicht", label: "Übersicht", group: "Wissen" },
    { href: "/assistent", label: "Assistent", group: "Wissen" },
    { href: "/suche", label: "Suche", group: "Wissen" },
    { href: "/sammlungen", label: "Sammlungen", group: "Inhalte", cap: "content" },
    { href: "/dokumente", label: "Dokumente", group: "Inhalte", cap: "content" },
    { href: "/quellen", label: "Quellen", group: "Inhalte", cap: "content" },
    { href: "/qualitaet", label: "Qualität", group: "Inhalte", cap: "quality" },
    { href: "/uebergaben", label: "Übergaben", group: "Kundenservice", cap: "inbox" },
    { href: "/vorlagen", label: "Antwortvorlagen", group: "Kundenservice", cap: "inbox" },
    { href: "/artikel", label: "Artikel", group: "Kundenservice", cap: "articles" },
    { href: "/analysen", label: "Analysen", group: "Auswertung", cap: "analytics" },
    { href: "/kosten", label: "Kosten", group: "Auswertung", cap: "usage" },
    { href: "/benutzer", label: "Benutzer", group: "Verwaltung", cap: "users" },
    { href: "/gruppen", label: "Gruppen", group: "Verwaltung", cap: "users" },
    { href: "/website-chat", label: "Website-Chat", group: "Verwaltung", cap: "widget" },
    { href: "/audit", label: "Audit-Log", group: "Verwaltung", cap: "audit" },
    { href: "/einstellungen", label: "Einstellungen", group: "Verwaltung", cap: "settings" },
  ];
  return (
    <StaffShell
      title={me.tenant.name}
      home={homeFor(me)}
      profileHref="/profil"
      items={items.filter((i) => !i.cap || caps.has(i.cap))}
    >
      {children}
    </StaffShell>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionGate
      fallback={
        <div className="max-w-3xl p-8 lg:ml-[236px] lg:p-12">
          <LoadingState rows={4} />
        </div>
      }
    >
      <Shell>{children}</Shell>
    </SessionGate>
  );
}
