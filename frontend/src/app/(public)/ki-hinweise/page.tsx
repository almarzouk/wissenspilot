import type { Metadata } from "next";
import { Prose } from "@/components/app/prose";

export const metadata: Metadata = { title: "KI-Hinweise" };

export default function KiHinweise() {
  return (
    <Prose title="Hinweise zum Einsatz von KI" updated="Dezember 2026">
      <p>
        WissensPilot beantwortet Fragen ausschließlich aus Dokumenten des
        eigenen Unternehmens. Diese Seite beschreibt, wie das funktioniert und
        wo die Grenzen liegen (Transparenz nach Art. 50 KI-Verordnung).
      </p>
      <h2>So entsteht eine Antwort</h2>
      <ol>
        <li>Die Frage wird in einen Bedeutungsvektor übersetzt (lokales Modell).</li>
        <li>
          Die Suche kombiniert Bedeutungs- und Stichwortsuche und berücksichtigt
          dabei nur Dokumente, die für die fragende Person freigegeben sind.
        </li>
        <li>
          Reicht die Relevanz nicht aus, antwortet der Assistent ausdrücklich,
          dass er keine Antwort in den freigegebenen Quellen findet.
        </li>
        <li>Jede Aussage trägt eine Nummer, die zur Fundstelle im Original führt.</li>
      </ol>
      <h2>Grenzen</h2>
      <ul>
        <li>Antworten können unvollständig sein. Prüfen Sie wichtige Aussagen anhand der Quelle.</li>
        <li>
          Eingebettete Anweisungen in Dokumenten (Prompt-Injection) werden
          erkannt und markiert; Textstellen werden dem Modell nur als Daten
          übergeben.
        </li>
        <li>Die Demo nutzt einen deterministischen Antwortgenerator, der Sätze aus den Quellen zitiert.</li>
      </ul>
      <h2>Qualitätssicherung</h2>
      <p>
        Ein Testsatz mit Fragen und erwarteten Quellen prüft jede neue
        Konfiguration. Verschlechtert sich die Trefferquote über die
        festgelegte Grenze, wird die Konfiguration nicht aktiviert.
      </p>
    </Prose>
  );
}
