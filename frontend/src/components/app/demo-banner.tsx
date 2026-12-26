"use client";

import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n";

/** Hinweis auf der Demo-Instanz. Wird über NEXT_PUBLIC_DEMO_MODE beim Build eingeschaltet. */
export function DemoBanner() {
  const { t } = useI18n();
  const pathname = usePathname();
  // Im eingebetteten Website-Chat zeigt das Widget selbst einen Hinweis
  if (process.env.NEXT_PUBLIC_DEMO_MODE !== "true" || pathname.startsWith("/widget/")) return null;
  return (
    <div
      role="note"
      data-demo-banner
      className="no-print sticky top-0 z-40 flex h-7 items-center justify-center gap-2 overflow-hidden bg-foreground px-4 text-center text-[13px] text-white"
    >
      <span className="font-medium text-mark">{t("Demo-Umgebung, keine echten Daten")}</span>
      <span className="hidden sm:inline">
        · {t("Demo-Konten sind schreibgeschützt")} · {t("Reset täglich 4:50 Uhr")}
      </span>
    </div>
  );
}
