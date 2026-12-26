import type { WallData } from "@/components/archive/model";

/** Beispieldaten für die Startseite. Texte und Rechte stammen aus dem erfundenen Demo-Archiv. */

export type Asker = "personal" | "vertrieb" | "website";

export const ASKERS: { value: Asker; label: string }[] = [
  { value: "personal", label: "Personalabteilung" },
  { value: "vertrieb", label: "Vertrieb" },
  { value: "website", label: "Website-Besucher" },
];

export interface Sample {
  id: string;
  question: string;
  document: string;
  collection: string;
  page: number;
  readers: Asker[];
  /** Antwortsätze, jeder mit der Fundstelle, auf die er sich stützt */
  answer: { text: string; from: string }[];
  sections: { heading: string; lines: { id: string; text: string }[] }[];
}

export const SAMPLES: Sample[] = [
  {
    id: "sabbatical",
    question: "Wie beantrage ich ein Sabbatical?",
    document: "Sabbatical-Programm",
    collection: "Personal (vertraulich)",
    page: 1,
    readers: ["personal"],
    answer: [
      { text: "Möglich ist es nach fünf Jahren im Betrieb, für drei bis sechs Monate.", from: "s1" },
      { text: "Stellen Sie den Antrag mindestens sechs Monate vorher bei der Personalabteilung.", from: "s5" },
      { text: "Die Entscheidung bekommen Sie innerhalb von vier Wochen.", from: "s6" },
    ],
    sections: [
      {
        heading: "Voraussetzungen",
        lines: [
          { id: "s1", text: "Ein Sabbatical von drei bis sechs Monaten ist nach fünf Jahren Betriebszugehörigkeit möglich." },
          { id: "s2", text: "Pro Abteilung dürfen gleichzeitig höchstens zwei Personen im Sabbatical sein." },
        ],
      },
      {
        heading: "Finanzierung",
        lines: [
          { id: "s3", text: "Das Sabbatical wird über ein Zeitwertkonto angespart." },
          { id: "s4", text: "Während der Ansparphase werden bis zu 20 Prozent des Gehalts zurückgestellt." },
        ],
      },
      {
        heading: "Antrag",
        lines: [
          { id: "s5", text: "Der Antrag geht mindestens sechs Monate vor Beginn an die Personalabteilung." },
          { id: "s6", text: "Die Entscheidung fällt innerhalb von vier Wochen gemeinsam mit der Bereichsleitung." },
        ],
      },
    ],
  },
  {
    id: "rabatt",
    question: "Wie viel Rabatt darf ich geben?",
    document: "Rabattstaffel und Konditionen",
    collection: "Vertrieb",
    page: 1,
    readers: ["vertrieb"],
    answer: [
      { text: "Ab zwei Maschinen 3 Prozent, ab fünf Maschinen 6 Prozent.", from: "s1" },
      { text: "Für mehr brauchen Sie die Freigabe der Vertriebsleitung.", from: "s2" },
      { text: "Skonto gibt es nicht.", from: "s5" },
    ],
    sections: [
      {
        heading: "Standardrabatte",
        lines: [
          { id: "s1", text: "Auf Listenpreise gelten folgende Rabatte: ab 2 Maschinen 3 Prozent, ab 5 Maschinen 6 Prozent." },
          { id: "s2", text: "Höhere Rabatte benötigen die Freigabe der Vertriebsleitung." },
        ],
      },
      {
        heading: "Rahmenverträge",
        lines: [{ id: "s3", text: "Bei mindestens drei Jahren Laufzeit gelten 8 Prozent ab 10 Maschinen und 10 Prozent ab 20 Maschinen." }],
      },
      {
        heading: "Zahlungsbedingungen",
        lines: [
          { id: "s4", text: "Standard sind 30 Prozent Anzahlung bei Auftrag, 60 Prozent bei Lieferung und 10 Prozent nach Abnahme." },
          { id: "s5", text: "Skonto wird nicht gewährt." },
        ],
      },
    ],
  },
  {
    id: "garantie",
    question: "Wie lange läuft die Garantie?",
    document: "FAQ: Garantie und Gewährleistung",
    collection: "Öffentliche FAQ",
    page: 1,
    readers: ["personal", "vertrieb", "website"],
    answer: [
      { text: "24 Monate ab Abnahme, mit Wartungsvertrag 36 Monate.", from: "s1" },
      { text: "Für die Spindel der BM-600 und BM-800 sind es immer 36 Monate.", from: "s2" },
      { text: "Verschleißteile gehören nicht dazu.", from: "s3" },
    ],
    sections: [
      {
        heading: "Garantie",
        lines: [
          { id: "s1", text: "Auf alle Neumaschinen gewährt Brakmann 24 Monate Garantie ab Abnahme, bei Abschluss eines Wartungsvertrags 36 Monate." },
          { id: "s2", text: "Auf die Spindel der BM-600 und BM-800 gelten 36 Monate unabhängig vom Wartungsvertrag." },
        ],
      },
      {
        heading: "Verschleißteile",
        lines: [{ id: "s3", text: "Verschleißteile wie Abstreifer, Filter und Werkzeugaufnahmen sind von der Garantie ausgenommen." }],
      },
    ],
  },
];

const GROUPS = ["Alle Mitarbeitenden", "Personal (HR)", "Vertrieb", "Technik & Service", "Einkauf", "Geschäftsführung"];

/** Sammlung, Gruppen mit Leserecht, Titel. Eine Zahl am Ende: so oft war das Dokument im Beispiel Quelle. */
const SHELVES: [string, string[], string[]][] = [
  ["Öffentliche FAQ", [], ["FAQ: Lieferzeiten 6", "FAQ: Garantie und Gewährleistung 11", "FAQ: Ersatzteile bestellen 4", "FAQ: Rücksendungen 2", "FAQ: Zahlung und Rechnung", "FAQ: Schulungen für Kunden 1", "FAQ: Anfahrt und Öffnungszeiten"]],
  ["Mitarbeiterhandbuch", ["Alle Mitarbeitenden"], ["Urlaub und Freistellung 14", "Arbeitszeit und Gleitzeit 5", "Mobiles Arbeiten und Homeoffice 12", "Reisekosten und Dienstreisen 7", "Krankmeldung und Arbeitsunfähigkeit 3", "Kantine und Verpflegung", "Elternzeit und Familie 2", "Onboarding: Die ersten Wochen"]],
  ["Personal (vertraulich)", ["Personal (HR)", "Geschäftsführung"], ["Sabbatical-Programm 5", "Gehaltsbänder 2026 3", "Bonusregelung für Führungskräfte", "Leitfaden: Abmahnung und Kündigung 1", "Dienstwagenregelung", "Personalkennzahlen 2025"]],
  ["Vertrieb", ["Vertrieb", "Geschäftsführung"], ["Rabattstaffel und Konditionen 10", "Angebotsprozess 4", "Provisionsmodell Außendienst 2", "Messeplanung 2026", "Referenzkunden und Besuche", "Vertriebsziele 2027 (Geschäftsführung)"]],
  ["Produktdokumentation", ["Technik & Service", "Vertrieb"], ["Betriebsanleitung BM-400 8", "Fehlercodes BM-400 13", "Wartungsplan BM-400 9", "Betriebsanleitung BM-600 2", "Fehlercodes BM-600 6", "Abnahmeprotokoll beim Kunden 1", "Leitfaden Servicebericht"]],
  ["Einkauf", ["Einkauf", "Geschäftsführung"], ["Beschaffungsrichtlinie 3", "Lieferantenbewertung 1", "Rahmenverträge im Einkauf", "Wareneingangsprüfung 2", "Zuständigkeiten im Einkauf"]],
];

export const SAMPLE_ARCHIVE: WallData = {
  groups: GROUPS.map((name) => ({ id: name, name, everyone: name === "Alle Mitarbeitenden" })),
  collections: SHELVES.map(([name, group_ids]) => ({ id: name, name, public: group_ids.length === 0, group_ids })),
  documents: SHELVES.flatMap(([collection_id, , titles]) =>
    titles.map((line) => {
      const m = /^(.*?)(?: (\d{1,2}))?$/.exec(line)!;
      return { id: `${collection_id}/${m[1]}`, title: m[1]!, collection_id, hits: Number(m[2] ?? 0), group_ids: m[1]!.startsWith("Vertriebsziele") ? ["Geschäftsführung"] : null };
    }),
  ),
};

/** Dieselben Muster wie in api/app/services/textproc.py */
export const PII: [string, RegExp][] = [
  ["E-Mail", /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g],
  ["IBAN", /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g],
  ["Telefon", /(?<![\w/])(?:\+49 ?|0049 ?|0)[1-9][\d /-]{6,}\d\b/g],
];

export const PII_TEXT =
  "Kunde meldet Spindelschaden an der BM-400. Rückruf erbeten unter 0171 2345678 oder per E-Mail an werkstatt@beispielfirma.example. Gutschrift bitte auf DE89 3704 0044 0532 0130 00, Rechnung 2026-1187 liegt bei.";

/** Zerlegt Text in Stücke: [Text, null] bleibt stehen, [Text, "IBAN"] wird geschwärzt. */
export function redact(text: string): [string, string | null][] {
  let parts: [string, string | null][] = [[text, null]];
  for (const [label, rx] of PII)
    parts = parts.flatMap(([s, l]): [string, string | null][] => {
      if (l) return [[s, l]];
      const out: [string, string | null][] = [];
      let at = 0;
      for (const m of s.matchAll(rx)) {
        out.push([s.slice(at, m.index), null], [m[0], label]);
        at = m.index + m[0].length;
      }
      return [...out, [s.slice(at), null]];
    });
  return parts.filter(([s]) => s);
}
