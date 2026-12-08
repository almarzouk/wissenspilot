import { Cog, Phone, Truck, Wrench } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Website-Chat (Demo)" };

/** Beispiel-Website der fiktiven Brakmann Maschinenbau GmbH mit eingebettetem Chat. */
export default function WidgetDemo() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="mb-6 rounded-xl bg-info-soft px-4 py-3 text-sm text-info">
        Diese Seite simuliert die öffentliche Website von Brakmann. Der Chat rechts ist das eingebettete Widget: Er kennt nur die
        öffentliche FAQ-Sammlung, nicht die internen Handbücher. Versuchen Sie z. B. „Wie lange gilt die Garantie?“ oder fragen Sie
        nach einem Menschen.
      </p>
      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Präzisionsmaschinen aus Lindenfeld</h1>
          <p className="mt-3 max-w-xl text-muted-foreground">
            Fräs- und Bearbeitungszentren der Baureihen BM-200 bis BM-800, Service in ganz Deutschland, Ersatzteile in 24 Stunden.
          </p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {[
              { icon: Cog, t: "Bearbeitungszentren", d: "BM-400, BM-600 und BM-800 für Serienfertigung." },
              { icon: Wrench, t: "Service & Wartung", d: "Wartungsverträge mit 36 Monaten Garantie." },
              { icon: Truck, t: "Ersatzteile", d: "Versand innerhalb von 24 Stunden ab Lager." },
              { icon: Phone, t: "Kontakt", d: "Hotline werktags 7 bis 18 Uhr." },
            ].map((x) => (
              <li key={x.t} className="rounded-2xl border bg-card p-5">
                <x.icon className="size-5 text-primary" aria-hidden />
                <p className="mt-2 font-semibold">{x.t}</p>
                <p className="text-sm text-muted-foreground">{x.d}</p>
              </li>
            ))}
          </ul>
        </div>
        <iframe
          src="/widget/wk_demo_brakmann"
          title="Website-Chat Brakmann"
          className="h-[600px] w-full rounded-2xl border shadow-[var(--shadow-card)]"
        />
      </div>
    </div>
  );
}
