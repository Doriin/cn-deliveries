/** Changes made to many parcels at once from the shipments list. Pure rules. */

/** The courier picked in the bulk bar: an id, null for "none" (take the parcels off their courier), undefined if nothing was picked. */
export function pickedCourier(raw: string | null | undefined): string | null | undefined {
  if (!raw) return undefined;
  return raw === "none" ? null : raw;
}

/** The result of a bulk change: the tracking numbers that could not be changed, out of `total` parcels. */
export function bulkOutcome(failed: string[], total: number): { ok?: boolean; error?: string; details?: string[] } {
  if (!failed.length) return { ok: true };
  return { error: failed.length >= total ? "bulkAllFailed" : "bulkSomeFailed", details: failed };
}
