/** Changes made to many parcels at once from the shipments list. Pure rules. */

/** The courier picked in the bulk bar: an id, null for "none" (take the parcels off their courier), undefined if nothing was picked. */
export function pickedCourier(raw: string | null | undefined): string | null | undefined {
  if (!raw) return undefined;
  return raw === "none" ? null : raw;
}

/** What stopped each parcel, told once per reason: `[["codNotCollected", ["CN-1", "CN-2"]]]`. */
export function byReason(failures: { no: string; why: string }[]): [string, string[]][] {
  const groups = new Map<string, string[]>();
  for (const f of failures) groups.set(f.why, [...(groups.get(f.why) ?? []), f.no]);
  return [...groups];
}

/** The result of a bulk change: how many parcels, out of `total`, could not be changed, and why. */
export function bulkOutcome(details: string[], failed: number, total: number): { ok?: boolean; error?: string; details?: string[] } {
  if (!failed) return { ok: true };
  return { error: failed >= total ? "bulkAllFailed" : "bulkSomeFailed", details };
}
