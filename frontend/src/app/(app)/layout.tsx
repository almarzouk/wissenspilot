"use client";

import {
  BarChart3,
  BookOpenText,
  ClipboardCheck,
  Coins,
  FileStack,
  FolderTree,
  Gauge,
  Headset,
  LayoutDashboard,
  MessageSquareText,
  MessagesSquare,
  Plug,
  ScrollText,
  Search,
  Settings,
  UserCog,
  Users,
} from "lucide-react";
import { StaffShell, type NavItem } from "@/components/app/staff-shell";
import { LoadingState } from "@/components/app/states";
import { SessionGate, useSession } from "@/lib/session";

function Shell({ children }: { children: React.ReactNode }) {
  const me = useSession();
  const caps = new Set(me.capabilities);
  const items: (NavItem & { cap?: string })[] = [
    { href: "/uebersicht", label: "Übersicht", icon: LayoutDashboard, group: "Wissen" },
    { href: "/assistent", label: "Assistent", icon: MessageSquareText, group: "Wissen" },
    { href: "/suche", label: "Suche", icon: Search, group: "Wissen" },
    { href: "/sammlungen", label: "Sammlungen", icon: FolderTree, group: "Inhalte", cap: "content" },
    { href: "/dokumente", label: "Dokumente", icon: FileStack, group: "Inhalte", cap: "content" },
    { href: "/quellen", label: "Quellen", icon: Plug, group: "Inhalte", cap: "content" },
    { href: "/qualitaet", label: "Qualität", icon: ClipboardCheck, group: "Inhalte", cap: "quality" },
    { href: "/uebergaben", label: "Übergaben", icon: Headset, group: "Kundenservice", cap: "inbox" },
    { href: "/vorlagen", label: "Antwortvorlagen", icon: MessagesSquare, group: "Kundenservice", cap: "inbox" },
    { href: "/artikel", label: "Artikel", icon: BookOpenText, group: "Kundenservice", cap: "articles" },
    { href: "/analysen", label: "Analysen", icon: BarChart3, group: "Auswertung", cap: "analytics" },
    { href: "/kosten", label: "Kosten", icon: Coins, group: "Auswertung", cap: "usage" },
    { href: "/benutzer", label: "Benutzer", icon: UserCog, group: "Verwaltung", cap: "users" },
    { href: "/gruppen", label: "Gruppen", icon: Users, group: "Verwaltung", cap: "users" },
    { href: "/website-chat", label: "Website-Chat", icon: Gauge, group: "Verwaltung", cap: "widget" },
    { href: "/audit", label: "Audit-Log", icon: ScrollText, group: "Verwaltung", cap: "audit" },
    { href: "/einstellungen", label: "Einstellungen", icon: Settings, group: "Verwaltung", cap: "settings" },
  ];
  return (
    <StaffShell
      title={me.tenant.name}
      home="/assistent"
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
        <div className="mx-auto max-w-3xl p-8">
          <LoadingState rows={4} />
        </div>
      }
    >
      <Shell>{children}</Shell>
    </SessionGate>
  );
}
