import type { Metadata } from "next";
import { Prose } from "@/components/app/prose";

export const metadata: Metadata = { title: "Impressum" };

export default function Impressum() {
  return (
    <Prose title="Impressum" updated="Dezember 2026">
      <p>
        Diese Anwendung ist ein Portfolio-Projekt. Die dargestellten Unternehmen
        „Brakmann Maschinenbau GmbH“ und „Kessling Logistik GmbH“, alle
        Mitarbeitenden, Dokumente und Zahlen sind frei erfunden. Ähnlichkeiten
        mit realen Personen oder Unternehmen sind zufällig.
      </p>
      <h2>Angaben gemäß § 5 DDG</h2>
      <p>
        Jumaa Almarzouk
        <br />
        Softwareentwicklung, Portfolio-Demo
        <br />
        Kontakt über das GitHub-Profil{" "}
        <a className="text-primary underline" href="https://github.com/almarzouk" rel="noopener noreferrer">
          github.com/almarzouk
        </a>
      </p>
      <h2>Hinweis zu KI-Antworten</h2>
      <p>
        Antworten des Assistenten werden automatisch aus den hinterlegten
        Demo-Dokumenten erzeugt. Sie sind Beispiele ohne Gewähr und keine
        Rechts-, Personal- oder Technikberatung.
      </p>
      <h2>Haftung für Links</h2>
      <p>Für Inhalte externer Seiten sind ausschließlich deren Betreiber verantwortlich.</p>
    </Prose>
  );
}
