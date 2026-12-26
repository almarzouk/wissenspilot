import "@fontsource-variable/onest";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { DemoBanner } from "@/components/app/demo-banner";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: {
    default: "WissensPilot · Brakmann Maschinenbau",
    template: "%s · WissensPilot",
  },
  description:
    "Unternehmenswissen mit Quellen: KI-Assistent für interne Dokumente mit Berechtigungen pro Dokument, Website-Chat und Qualitätstests.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.svg" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="de">
      <body className="min-h-dvh">
        <a
          href="#inhalt"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-mark focus:px-4 focus:py-3 focus:font-medium"
        >
          Zum Inhalt springen
        </a>
        <Providers>
          <DemoBanner />
          {children}
        </Providers>
      </body>
    </html>
  );
}
