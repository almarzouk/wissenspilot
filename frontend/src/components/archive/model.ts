import type { S } from "@/lib/api";

export type Archive = S<"Archive">;
export type ArchiveDoc = S<"ArchiveDocument">;
export type ArchiveCol = S<"ArchiveCollection">;

/** Was das Bild braucht. Die Startseite der Website liefert dieselbe Form mit Beispieldaten. */
export interface WallData {
  groups: { id: string; name: string; everyone: boolean }[];
  collections: { id: string; name: string; public: boolean; group_ids: string[] }[];
  documents: { id: string; title: string; collection_id: string; group_ids?: string[] | null; hits: number }[];
}

export const EVERYTHING = "alle";
export const VISITOR = "website";

export const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Gruppen, deren Rechte jemand aus der gewählten Gruppe hat. Gruppen, in denen alle sind, zählen immer mit. */
function rightsOf(data: WallData, lens: string): Set<string> {
  if (lens === VISITOR) return new Set();
  return new Set(data.groups.filter((g) => g.everyone || slug(g.name) === lens).map((g) => g.id));
}

/** Dieselbe Regel wie im Backend: Sammlung öffentlich oder freigegeben, dazu eine mögliche Sperre am Dokument. */
export function readableFor(data: WallData, lens: string): Set<string> | null {
  if (lens === EVERYTHING) return null;
  const rights = rightsOf(data, lens);
  const open = new Set(data.collections.filter((c) => c.public || c.group_ids.some((g) => rights.has(g))).map((c) => c.id));
  return new Set(
    data.documents.filter((d) => open.has(d.collection_id) && (!d.group_ids?.length || d.group_ids.some((g) => rights.has(g)))).map((d) => d.id),
  );
}

/** Welche Gruppen ein Dokument lesen dürfen, einmal für Ja und einmal für Nein. */
export function groupsFor(data: WallData, doc: WallData["documents"][number]) {
  const col = data.collections.find((c) => c.id === doc.collection_id);
  const all = data.groups.filter((g) => !g.everyone);
  const reads = (lens: string) => readableFor({ ...data, collections: col ? [col] : [], documents: [doc] }, lens)?.has(doc.id) ?? true;
  return { public: !!col?.public, yes: all.filter((g) => reads(slug(g.name))), no: all.filter((g) => !reads(slug(g.name))), everyone: data.groups.some((g) => g.everyone) && reads("") };
}

/** Wie oft unterstrichen wird: nie, selten, oft, sehr oft */
export function usage(hits: number): 0 | 1 | 2 | 3 {
  return hits === 0 ? 0 : hits < 4 ? 1 : hits < 10 ? 2 : 3;
}
