import Link from "next/link";
import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <rect width="32" height="32" rx="8" fill="#14532d" />
      <path
        d="M8 9h7a3 3 0 0 1 3 3v12a2.5 2.5 0 0 0-2.5-2.5H8zM24 9h-3a3 3 0 0 0-3 3"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="23.5" cy="19.5" r="3" fill="none" stroke="#86efac" strokeWidth="2.2" />
      <path d="m25.7 21.7 2.3 2.3" stroke="#86efac" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({
  href = "/",
  light,
  compact,
}: {
  href?: string;
  light?: boolean;
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-2.5 rounded-lg"
      aria-label="WissensPilot Startseite"
    >
      <BrandMark />
      {!compact && (
        <span className="leading-tight">
          <span
            className={cn(
              "block text-[15px] font-semibold tracking-tight",
              light ? "text-white" : "text-foreground",
            )}
          >
            WissensPilot
          </span>
          <span
            className={cn(
              "block text-[11px]",
              light ? "text-sidebar-muted" : "text-muted-foreground",
            )}
          >
            Brakmann Maschinenbau GmbH
          </span>
        </span>
      )}
    </Link>
  );
}

export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav
      className={cn(
        "flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground",
        className,
      )}
      aria-label="Rechtliches"
    >
      <Link href="/impressum" className="hover:text-foreground">
        Impressum
      </Link>
      <Link href="/datenschutz" className="hover:text-foreground">
        Datenschutz
      </Link>
      <Link href="/barrierefreiheit" className="hover:text-foreground">
        Barrierefreiheit
      </Link>
      <Link href="/ki-hinweise" className="hover:text-foreground">
        KI-Hinweise
      </Link>
    </nav>
  );
}

/** Pflichthinweis unter KI-Ausgaben */
export function AiNotice({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      KI-gestützte Antwort aus internen Dokumenten. Bitte bei wichtigen
      Entscheidungen die verlinkte Quelle prüfen.
    </p>
  );
}
