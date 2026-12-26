import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/lib/labels";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  back,
  meta,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  meta?: React.ReactNode;
}) {
  return (
    <div className="mb-9 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        {back && (
          <Link
            href={back.href}
            className="mb-4 inline-flex min-h-8 items-center gap-1 text-[15px] underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]"
          >
            <ChevronLeft className="size-4" aria-hidden /> {back.label}
          </Link>
        )}
        <h1 className="display text-[clamp(2.25rem,1.5rem+2.6vw,3.5rem)] [overflow-wrap:anywhere]">
          {title}
        </h1>
        {description && (
          <p className="mt-3 max-w-2xl text-[17px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
        {meta && (
          <div className="mt-4 flex flex-wrap items-center gap-2">{meta}</div>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "min-w-0 border-t-2 border-foreground",
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex flex-col gap-3 pt-3.5 pb-1 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {title && <h2 className="text-[22px] leading-tight font-medium tracking-[-0.025em]">{title}</h2>}
            {description && (
              <p className="mt-1 max-w-prose text-[15px] text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          {actions && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          )}
        </header>
      )}
      <div className={cn("pt-4", bodyClassName)}>{children}</div>
    </section>
  );
}

const toneClass: Record<Tone, string> = {
  neutral: "hl-grey",
  info: "hl-blue",
  success: "hl-green",
  warning: "hl-orange",
  danger: "hl-red",
  primary: "",
  promo: "hl-orange",
  ai: "",
};

export function StatusBadge({
  map,
  value,
  className,
}: {
  map: Record<string, { label: string; tone: Tone }>;
  value: string;
  className?: string;
}) {
  const s = map[value] ?? { label: value, tone: "neutral" as Tone };
  return (
    <Badge className={cn(toneClass[s.tone], className)}>
      {s.label}
    </Badge>
  );
}

export function ToneBadge({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return <Badge className={cn(toneClass[tone], className)}>{children}</Badge>;
}

export function Money({
  cents,
  className,
  strong,
}: {
  cents: number | null | undefined;
  className?: string;
  strong?: boolean;
}) {
  return (
    <span
      className={cn(
        "tabular whitespace-nowrap",
        strong && "font-semibold",
        className,
      )}
    >
      {money(cents)}
    </span>
  );
}

export function Stat({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  href?: string;
}) {
  const body = (
    <div className="flex h-full flex-col border-t-2 border-foreground pt-3">
      <div className="text-[15px] text-muted-foreground">{label}</div>
      <div className="mt-2 text-[clamp(1.875rem,1.4rem+1.2vw,2.5rem)] leading-none font-medium tracking-[-0.045em]">
        <span className={cn(href && "swipe pr-1")}>{value}</span>
      </div>
      {hint && <div className="mt-2.5 text-sm text-muted-foreground">{hint}</div>}
    </div>
  );
  return href ? (
    <Link href={href} className="group block">
      {body}
    </Link>
  ) : (
    body
  );
}

export function KeyValues({
  items,
  className,
}: {
  items: [React.ReactNode, React.ReactNode][];
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-1 gap-x-8 gap-y-4 text-[15px] sm:grid-cols-2",
        className,
      )}
    >
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="mt-0.5 font-medium break-words">{v ?? "–"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AddressBlock({
  a,
}: {
  a?: {
    recipient?: string;
    street?: string;
    postalCode?: string;
    city?: string;
    label?: string;
  } | null;
}) {
  if (!a) return <span className="text-muted-foreground">–</span>;
  return (
    <address className="text-sm not-italic leading-relaxed">
      <span className="font-medium">{a.recipient}</span>
      <br />
      {a.street}
      <br />
      {a.postalCode} {a.city}
    </address>
  );
}

export { toneClass };

export function ProgressBar({
  value,
  tone = "primary",
  label,
}: {
  value: number;
  tone?: "primary" | "warning" | "danger";
  label: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  const color =
    tone === "danger"
      ? "bg-destructive"
      : tone === "warning"
        ? "bg-warning"
        : "bg-mark";
  return (
    <div
      className="h-3.5 w-full overflow-hidden bg-muted"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div
        className={cn("h-full border-r-2 border-foreground transition-[width] duration-500", color)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
