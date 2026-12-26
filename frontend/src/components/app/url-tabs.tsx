"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

/** Reiter, deren Auswahl in der URL steht (?tab=…), damit Links und „Zurück“ funktionieren */
export function useTab(tabs: readonly string[], key = "tab") {
  const sp = useSearchParams();
  const t = sp.get(key);
  return t && tabs.includes(t) ? t : tabs[0]!;
}

export function UrlTabs({
  tabs,
  current,
  param = "tab",
  className,
}: {
  tabs: { value: string; label: string; count?: number }[];
  current: string;
  param?: string;
  className?: string;
}) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Ansicht"
      className={cn(
        "-ml-3 mb-6 flex flex-wrap gap-x-1 gap-y-1",
        className,
      )}
    >
      {tabs.map((t, i) => (
        <Link
          key={t.value}
          href={i === 0 ? pathname : `${pathname}?${param}=${t.value}`}
          aria-current={t.value === current ? "page" : undefined}
          scroll={false}
          className={cn(
            "inline-flex min-h-9 items-center px-3 text-[17px] tracking-[-0.01em]",
            t.value === current
              ? "hl font-semibold"
              : "text-muted-foreground hover:text-foreground hover:underline hover:decoration-[1.5px] hover:underline-offset-4",
          )}
        >
          {t.label}
          {t.count != null && (
            <span className="ml-1.5 text-sm tabular">{t.count}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
