import type { Metadata } from "next";
import { Prose } from "@/components/app/prose";

export const metadata: Metadata = { title: "Barrierefreiheit" };

export default function Barrierefreiheit() {
  return (
    <Prose title="Erklärung zur Barrierefreiheit" updated="Dezember 2026">
      <p>
        WissensPilot orientiert sich an WCAG 2.1 Stufe AA. Die Hauptseiten
        werden automatisiert mit axe-core geprüft.
      </p>
      <h2>Umgesetzt</h2>
      <ul>
        <li>Vollständige Bedienung per Tastatur, sichtbare Fokusrahmen, Sprunglink zum Inhalt.</li>
        <li>Antworten des Assistenten werden über eine Live-Region angekündigt.</li>
        <li>Quellenmarker sind beschriftete Schaltflächen („Quelle 2 anzeigen“).</li>
        <li>Farbkontraste von mindestens 4,5:1 für Text.</li>
        <li>Oberfläche auf Deutsch und Englisch.</li>
      </ul>
      <h2>Bekannte Einschränkungen</h2>
      <ul>
        <li>Die Vorschau von PDF-Originalen hängt vom Browser ab; die Textansicht ist immer verfügbar.</li>
        <li>Diagramme haben eine Tabellenalternative nur in den Analysen.</li>
      </ul>
      <h2>Feedback</h2>
      <p>Barrieren melden Sie bitte über die im Impressum genannte Kontaktmöglichkeit.</p>
    </Prose>
  );
}
