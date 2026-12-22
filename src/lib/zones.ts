import type { Locality, Zone } from "@prisma/client";
import { normalizeLocality } from "./text";

export function zoneName(z: Pick<Zone, "nameRo" | "nameRu" | "nameEn">, locale: string): string {
  return locale === "ru" ? z.nameRu : locale === "en" ? z.nameEn : z.nameRo;
}

type Known = Pick<Locality, "key" | "name" | "zoneId">;

/**
 * The localities typed for a zone (`zoneId` null: a new one), each once. `elsewhere`: the ones that belong to another zone and whose
 * move the person did not confirm (`confirmed`, keys), because moving one changes the price there. A moved one keeps its name.
 */
export function placeLocalities<K extends Known>(typed: string[], known: K[], zoneId: string | null, confirmed: string[]): { rows: { key: string; name: string }[]; elsewhere: K[] } {
  const others = new Map(known.filter((k) => k.zoneId !== zoneId).map((k) => [k.key, k]));
  const rows = new Map<string, string>();
  for (const name of typed) {
    const key = normalizeLocality(name);
    if (key && !rows.has(key)) rows.set(key, others.get(key)?.name ?? name.trim());
  }
  return {
    rows: [...rows].map(([key, name]) => ({ key, name })),
    elsewhere: [...rows.keys()].filter((k) => !confirmed.includes(k)).map((k) => others.get(k)).filter((k) => k !== undefined),
  };
}
