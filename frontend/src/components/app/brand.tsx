"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Zeichen: eine Textzeile, die die Keilspitze eines Textmarkers gerade anstreicht. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-9", className)} aria-hidden>
      <path d="M3 15h23.5l-3 12H0z" fill="#fbf035" />
      <path d="M4 7h22M4 21h15M4 34h27" stroke="#0f1013" strokeWidth="3" />
      <path d="M26.5 15 36 5.5l4 4L30 23l-6.5 4z" fill="#0f1013" />
    </svg>
  );
}

export function Brand({
  href = "/",
  sub,
  className,
}: {
  href?: string;
  sub?: string;
  className?: string;
}) {
  return (
    <Link href={href} className={cn("flex items-center gap-3", className)}>
      <BrandMark />
      <span className="leading-tight">
        <span className="block text-[19px] font-semibold tracking-[-0.035em]">WissensPilot</span>
        {sub && <span className="block text-[13px] tracking-[-0.02em] whitespace-nowrap text-muted-foreground">{sub}</span>}
      </span>
    </Link>
  );
}

export function LocaleSwitch({ className }: { className?: string }) {
  const { locale, setLocale } = useI18n();
  return (
    <div role="group" aria-label="Sprache / Language" className={cn("flex items-center", className)}>
      {(["de", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={locale === l}
          onClick={() => setLocale(l)}
          className={cn("min-h-11 px-1.5 text-[15px]", locale !== l && "text-muted-foreground hover:text-foreground")}
        >
          <span className={cn("px-[0.34em] py-[0.12em]", locale === l && "hl font-semibold")}>{l === "de" ? "Deutsch" : "English"}</span>
        </button>
      ))}
    </div>
  );
}

export function LegalLinks({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <nav className={cn("flex flex-wrap gap-x-5 gap-y-2 text-sm", className)} aria-label={t("Rechtliches")}>
      {[
        ["/impressum", "Impressum"],
        ["/datenschutz", "Datenschutz"],
        ["/barrierefreiheit", "Barrierefreiheit"],
        ["/ki-hinweise", "KI-Hinweise"],
      ].map(([href, label]) => (
        <Link key={href} href={href!} className="underline decoration-1 underline-offset-4 hover:decoration-[3px]">
          {t(label!)}
        </Link>
      ))}
    </nav>
  );
}

/** Pflichthinweis unter KI-Ausgaben */
export function AiNotice({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <p className={cn("text-[13px] text-muted-foreground", className)}>
      {t("KI-gestützte Antwort aus internen Dokumenten. Bitte bei wichtigen Entscheidungen die verlinkte Quelle prüfen.")}
    </p>
  );
}
