import type { Metadata } from "next";

export const metadata: Metadata = { title: "Website-Chat (Demo)" };

const OFFER = [
  ["Bearbeitungszentren", "BM-400, BM-600 und BM-800 für die Serienfertigung"],
  ["Service und Wartung", "Mit Wartungsvertrag 36 Monate Garantie"],
  ["Ersatzteile", "Versand innerhalb von 24 Stunden ab Lager"],
  ["Hotline", "Werktags von 7 bis 18 Uhr"],
];

/** Beispiel-Website der fiktiven Brakmann Maschinenbau GmbH mit eingebettetem Chat. */
export default function WidgetDemo() {
  return (
    <div className="mx-auto grid max-w-[1440px] gap-x-20 gap-y-12 px-5 pt-6 pb-20 lg:grid-cols-[minmax(0,1fr)_420px] lg:px-14">
      <div>
        <p className="max-w-2xl text-[17px] leading-relaxed">
          <span className="hl hl-lines">
            So sieht der Chat auf der Website der erfundenen Firma Brakmann aus. Er kennt nur die öffentlichen Dokumente, nicht die internen Handbücher.
          </span>
        </p>
        <h1 className="display mt-10 max-w-[9em] text-[clamp(2.75rem,1.4rem+4.6vw,5.5rem)]">Fräsen aus Lindenfeld</h1>
        <ul className="mt-10 max-w-2xl border-t-2 border-foreground">
          {OFFER.map(([title, text]) => (
            <li key={title} className="grid gap-x-8 border-b py-4 sm:grid-cols-2">
              <h2 className="text-[20px] font-medium tracking-[-0.025em]">{title}</h2>
              <p className="text-[16px] leading-7">{text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 max-w-xl text-[17px] leading-relaxed">
          Zum Ausprobieren: „Wie lange gilt die Garantie?“ oder „Was verdient ein Abteilungsleiter?“. Auf die zweite Frage bekommen Besucher keine Antwort.
        </p>
      </div>
      <iframe src="/widget/wk_demo_brakmann" title="Website-Chat Brakmann" className="h-[640px] w-full border-2 border-foreground" />
    </div>
  );
}
