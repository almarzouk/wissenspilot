import type { Metadata } from "next";
import { Prose } from "@/components/app/prose";

export const metadata: Metadata = { title: "Datenschutz" };

export default function Datenschutz() {
  return (
    <Prose title="Datenschutzerklärung" updated="Dezember 2026">
      <p>
        Diese Demo verarbeitet ausschließlich erfundene Daten. Bitte geben Sie
        keine echten personenbezogenen Daten ein. Demo-Konten sind
        schreibgeschützt; alle Daten werden jede Nacht um 4:50 Uhr vollständig
        zurückgesetzt.
      </p>
      <h2>Verantwortlicher</h2>
      <p>Verantwortlich ist der im Impressum genannte Betreiber der Demo.</p>
      <h2>Server-Protokolle</h2>
      <p>
        Beim Aufruf werden technisch notwendige Daten verarbeitet (Zeitpunkt,
        Pfad, Statuscode, Anfrage-ID). IP-Adressen werden nur gekürzt (IPv4 /24,
        IPv6 /48) im Audit-Log gespeichert und kurzzeitig für die
        Ratenbegrenzung genutzt. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.
      </p>
      <h2>Cookies</h2>
      <p>
        Es werden nur zwei technisch notwendige Cookies gesetzt: ein
        kurzlebiges Sitzungs-Token und ein Erneuerungs-Token (HttpOnly,
        SameSite=Lax). Der Website-Chat speichert eine zufällige Sitzungskennung
        im Browser. Es gibt keine Analyse-, Werbe- oder Tracking-Cookies, daher
        ist kein Einwilligungsbanner nötig (§ 25 Abs. 2 TDDDG).
      </p>
      <h2>Fragen an den Assistenten</h2>
      <ul>
        <li>
          Unterhaltungen gehören der jeweiligen Person und sind nur für sie
          sichtbar. Sie werden nach der eingestellten Frist (Standard 90 Tage)
          automatisch gelöscht.
        </li>
        <li>
          Für Auswertungen (häufige Fragen, Wissenslücken) werden Fragen ohne
          Personenbezug gespeichert.
        </li>
        <li>
          Beim Einlesen von Dokumenten werden E-Mail-Adressen, Telefonnummern
          und IBANs automatisch geschwärzt, bevor Texte indexiert werden.
        </li>
      </ul>
      <h2>KI-Verarbeitung</h2>
      <p>
        Die Suche läuft vollständig auf dem eigenen Server (lokale
        Embedding-Modelle, PostgreSQL mit pgvector). Die Demo erzeugt Antworten
        ohne externen Dienst. Wird ein Sprachmodell eines Anbieters
        eingeschaltet, werden nur die zur Frage passenden Textstellen übertragen;
        Kosten werden protokolliert und durch Tages- und Monatsbudgets begrenzt.
      </p>
      <h2>Ihre Rechte</h2>
      <ul>
        <li>Auskunft (Art. 15 DSGVO): im Profil als JSON-Export Ihrer Unterhaltungen.</li>
        <li>Löschung (Art. 17 DSGVO): im Profil können Sie alle Unterhaltungen sofort löschen.</li>
        <li>Berichtigung, Einschränkung, Widerspruch und Beschwerde bei einer Aufsichtsbehörde.</li>
      </ul>
    </Prose>
  );
}
