"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brand, LegalLinks, LocaleSwitch } from "@/components/app/brand";
import { useI18n } from "@/lib/i18n";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <div className="flex min-h-[calc(100dvh-var(--banner-h))] flex-col">
      <header className="mx-auto flex h-[74px] w-full max-w-[1440px] items-center justify-between gap-4 px-5 lg:px-14">
        <Brand href="/" />
        <div className="flex items-center gap-5">
          <LocaleSwitch className="max-sm:hidden" />
          {pathname !== "/login" && (
            <Link href="/login" className="group py-2 text-[17px] font-medium">
              <span className="swipe underline decoration-2 underline-offset-[6px]">{t("Anmelden")}</span>
            </Link>
          )}
        </div>
      </header>
      <main id="inhalt" className="flex-1">
        {children}
      </main>
      <footer className="mt-auto w-full">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 lg:px-14">
          <div className="flex flex-col gap-4 border-t-2 border-foreground py-7 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">{t("© 2026 WissensPilot, Portfolio-Demo. Brakmann Maschinenbau GmbH ist erfunden.")}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <LegalLinks />
              <LocaleSwitch className="-ml-2.5 sm:hidden" />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
