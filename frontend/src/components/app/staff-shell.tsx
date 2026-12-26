"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Brand, BrandMark } from "@/components/app/brand";
import { UserMenu } from "@/components/app/user-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
  group?: string;
  badge?: number;
}

/** Navigation als Inhaltsverzeichnis: reiner Text, die aktuelle Seite ist angestrichen. */
function Index({ items, large, onNavigate }: { items: NavItem[]; large?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const groups = [...new Set(items.map((i) => i.group ?? ""))];
  return (
    <nav aria-label={t("Hauptnavigation")} className={large ? "space-y-7" : "space-y-3.5"}>
      {groups.map((g) => (
        <div key={g}>
          {g && <p className={cn("text-muted-foreground", large ? "mb-1.5 text-[15px]" : "mb-0.5 text-[13px]")}>{t(g)}</p>}
          <ul>
            {items
              .filter((i) => (i.group ?? "") === g)
              .map((i) => {
                const active = i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(i.href + "/");
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex items-baseline",
                        large ? "py-1 text-[30px] leading-tight font-medium tracking-[-0.035em]" : "py-[2px] text-[16px] leading-[23px] tracking-[-0.01em]",
                      )}
                    >
                      <span className={cn("-ml-[0.34em]", active ? "hl font-semibold" : "swipe px-[0.34em] py-[0.06em]")}>{t(i.label)}</span>
                      {!!i.badge && (
                        <span className={cn("ml-1 bg-foreground px-1.5 font-semibold text-white tabular", large ? "text-base" : "text-[12px] leading-5")}>
                          {i.badge}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** App-Rahmen: links das Inhaltsverzeichnis, auf dem Telefon als ganzseitiges Menü. */
export function StaffShell({
  title,
  home,
  items,
  profileHref,
  children,
}: {
  title: string;
  home: string;
  items: NavItem[];
  profileHref: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { t } = useI18n();
  const wide = pathname === "/assistent"; // füllt den Platz selbst
  return (
    <div className="min-h-[calc(100dvh-var(--banner-h))] lg:grid lg:grid-cols-[236px_minmax(0,1fr)]">
      <div className="hidden lg:block">
        <aside className="sticky top-[var(--banner-h)] flex h-[calc(100dvh-var(--banner-h))] flex-col overflow-y-auto pt-5 pr-3 pb-4 pl-7 scrollbar-thin">
          <Brand href={home} sub={title.replace(/ (GmbH|AG|KG|SE).*$/, "")} />
          <div className="mt-5 flex-1">
            <Index items={items} />
          </div>
          <div className="mt-4">
            <UserMenu profileHref={profileHref} />
          </div>
        </aside>
      </div>
      <div className="min-w-0">
        <header className="sticky top-[var(--banner-h)] z-30 flex h-16 items-center gap-3 border-b-2 border-foreground bg-background px-5 lg:hidden">
          <Link href={home} className="flex items-center gap-2.5 text-lg font-semibold tracking-[-0.035em]">
            <BrandMark className="size-8" />
            WissensPilot
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <button type="button" className="min-h-11 px-3 text-[17px] font-medium underline decoration-2 underline-offset-[6px]">
                  {t("Menü")}
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="max-w-none overflow-y-auto border-none px-6 pt-6 pb-12">
                <SheetTitle className="sr-only">{t("Menü")}</SheetTitle>
                <div className="mb-8 pr-12">
                  <Brand href={home} sub={title} />
                </div>
                <Index large items={items} onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <UserMenu profileHref={profileHref} compact />
          </div>
        </header>
        <main id="inhalt" className={wide ? "w-full" : "w-full max-w-[1320px] px-5 pt-8 pb-20 lg:px-12 lg:pt-10"}>
          {children}
        </main>
      </div>
    </div>
  );
}
