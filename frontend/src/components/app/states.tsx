"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const LINES = ["94%", "78%", "88%", "62%", "91%", "70%", "83%", "54%"];

/** Platzhalter in Form von Textzeilen */
export function LoadingState({ rows = 5, className }: { rows?: number; className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn("space-y-3.5 py-2", className)} role="status" aria-live="polite">
      <span className="sr-only">{t("Wird geladen …")}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-5 max-w-full" style={{ width: LINES[i % LINES.length], animationDelay: `${i * 90}ms` }} />
      ))}
    </div>
  );
}

/** Leere Liste: unbeschriebene Zeilen statt eines Sinnbilds. */
export function EmptyState({
  title = "Noch keine Einträge",
  hint,
  action,
  className,
}: {
  title?: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-6 border-t-2 border-foreground py-8 sm:grid-cols-[minmax(0,1fr)_minmax(120px,260px)] sm:items-end", className)}>
      <div>
        <p className="text-2xl font-medium tracking-[-0.03em]">{title}</p>
        {hint && <p className="mt-2 max-w-md text-[15px] text-muted-foreground">{hint}</p>}
        {action && <div className="mt-5">{action}</div>}
      </div>
      <div aria-hidden className="hidden space-y-5 sm:block">
        <i className="block h-0.5 bg-border" />
        <i className="block h-0.5 bg-border" />
        <i className="block h-0.5 w-2/3 bg-border" />
      </div>
    </div>
  );
}

export function ForbiddenState({ hint }: { hint?: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="max-w-2xl py-10">
      <p className="text-4xl font-medium tracking-[-0.04em]">{t("Kein Zugriff")}</p>
      <p className="mt-3 max-w-md text-[17px] text-muted-foreground">
        {hint ?? t("Für diesen Bereich fehlt Ihrer Rolle die Berechtigung. Wenden Sie sich bei Bedarf an Ihre Administration.")}
      </p>
      <div aria-hidden className="mt-8 space-y-2.5">
        <div className="flex gap-2">
          <i className="bar h-6 w-2/5" />
          <i className="bar h-6 w-1/4" />
          <i className="bar h-6 flex-1" />
        </div>
        <div className="flex gap-2">
          <i className="bar h-6 w-1/5" />
          <i className="bar h-6 w-3/5" />
        </div>
        <div className="flex gap-2">
          <i className="bar h-6 w-1/3" />
          <i className="bar h-6 w-1/6" />
          <i className="bar h-6 w-1/4" />
        </div>
      </div>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  const e = error instanceof ApiError ? error : null;
  if (e?.forbidden) return <ForbiddenState hint={e.message} />;
  if (e?.status === 404)
    return <EmptyState title={t("Nicht gefunden")} hint={t("Der Eintrag existiert nicht oder gehört nicht zu Ihrem Konto.")} />;
  return (
    <div role="alert" className="border-t-2 border-destructive py-8">
      <p className="text-2xl font-medium tracking-[-0.03em]">
        <span className="wavy">{t(e?.message ?? "Die Daten konnten nicht geladen werden.")}</span>
      </p>
      <p className="mt-3 max-w-md text-[15px] text-muted-foreground">
        {t("Bitte versuchen Sie es erneut. Besteht das Problem weiter, melden Sie sich beim Support.")}
      </p>
      {onRetry && (
        <Button variant="outline" className="mt-5" onClick={onRetry}>
          {t("Erneut versuchen")}
        </Button>
      )}
    </div>
  );
}

/** Rendert die vier Zustände (laden, Fehler/403, leer, Daten) einer Abfrage einheitlich. */
export function QueryView<T>({
  query,
  children,
  empty,
  isEmpty,
  loading,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => React.ReactNode;
  empty?: React.ReactNode;
  isEmpty?: (data: T) => boolean;
  loading?: React.ReactNode;
}) {
  if (query.isPending) return <>{loading ?? <LoadingState />}</>;
  if (query.isError)
    return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  const data = query.data as T;
  const emptyCheck =
    isEmpty ??
    ((d: T) =>
      Array.isArray(d)
        ? d.length === 0
        : d && typeof d === "object" && "items" in d
          ? (d as { items: unknown[] }).items.length === 0
          : false);
  if (emptyCheck(data)) return <>{empty ?? <EmptyState />}</>;
  return <>{children(data)}</>;
}
