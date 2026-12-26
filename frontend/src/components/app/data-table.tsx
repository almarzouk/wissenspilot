"use client";

import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { number } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
  /** In der mobilen Kartenansicht ausblenden */
  hideOnMobile?: boolean;
  /** Als Titelzeile der mobilen Karte verwenden */
  primary?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  href,
  caption,
  dense,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  href?: (row: T) => string;
  caption?: string;
  dense?: boolean;
}) {
  const primary = columns.find((c) => c.primary) ?? columns[0]!;
  const rest = columns.filter((c) => c !== primary && !c.hideOnMobile);
  return (
    <>
      <div className="hidden md:block">
        <Table>
          {caption && <caption className="sr-only">{caption}</caption>}
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {columns.map((c) => (
                <TableHead
                  key={c.key}
                  className={cn(
                    c.align === "right" && "text-right",
                    c.align === "center" && "text-center",
                    c.className,
                  )}
                >
                  {c.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow
                key={rowKey(r)}
                className={cn(href && "group relative cursor-pointer")}
              >
                {columns.map((c, i) => (
                  <TableCell
                    key={c.key}
                    className={cn(
                      dense ? "py-2" : "py-3",
                      c.align === "right" && "text-right",
                      c.align === "center" && "text-center",
                      c.className,
                    )}
                  >
                    {href && i === 0 ? (
                      <Link
                        href={href(r)}
                        className="font-medium text-foreground after:absolute after:inset-0"
                      >
                        {c.cell(r)}
                      </Link>
                    ) : (
                      <div
                        className={cn(
                          href &&
                            "relative z-10 pointer-events-none [&_a]:pointer-events-auto [&_button]:pointer-events-auto",
                        )}
                      >
                        {c.cell(r)}
                      </div>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="border-t-2 border-foreground md:hidden" aria-label={caption}>
        {rows.map((r) => {
          const inner = (
            <>
              <div className="text-[17px] font-medium">{primary.cell(r)}</div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                {rest.map((c) => (
                  <div key={c.key} className="min-w-0">
                    <dt className="text-[13px] text-muted-foreground">
                      {c.header}
                    </dt>
                    <dd className="truncate">{c.cell(r)}</dd>
                  </div>
                ))}
              </dl>
            </>
          );
          return (
            <li
              key={rowKey(r)}
              className="border-b py-4"
            >
              {href ? (
                <Link href={href(r)} className="block">
                  {inner}
                </Link>
              ) : (
                inner
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Listenparameter (Seite, Suche, Filter) in der URL halten, damit Links und Zurück funktionieren. */
export function useListParams(defaults: Record<string, string> = {}) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const get = (k: string) => sp.get(k) ?? defaults[k] ?? "";
  const set = (
    patch: Record<string, string | number | null | undefined>,
    resetPage = true,
  ) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined || v === "") next.delete(k);
      else next.set(k, String(v));
    }
    if (resetPage && !("page" in patch)) next.delete("page");
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };
  const page = Math.max(1, Number(get("page") || 1));
  return { get, set, page };
}

export function SearchBox({
  value,
  onChange,
  placeholder = "Suchen …",
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  useEffect(() => {
    if (v === value) return;
    const t = setTimeout(() => onChange(v), 300);
    return () => clearTimeout(t);
  }, [v, value, onChange]);
  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-foreground"
        aria-hidden
      />
      <Input
        type="search"
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        className="pl-10"
        aria-label={placeholder}
      />
    </div>
  );
}

export function FilterSelect({
  value,
  onChange,
  options,
  label,
  emptyLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  label: string;
  emptyLabel?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="field h-11 px-3 text-[15px]"
    >
      <option value="">{emptyLabel ?? `${label}: alle`}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Toolbar({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
      {children}
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  total,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPage: (p: number) => void;
}) {
  if (total === 0) return null;
  return (
    <nav
      className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[15px]"
      aria-label="Seiten"
    >
      <span className="text-muted-foreground">
        {number(total)} {total === 1 ? "Eintrag" : "Einträge"} · Seite {page}{" "}
        von {Math.max(1, totalPages)}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          aria-label="Vorherige Seite"
        >
          <ChevronLeft /> Zurück
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          aria-label="Nächste Seite"
        >
          Weiter <ChevronRight />
        </Button>
      </div>
    </nav>
  );
}
