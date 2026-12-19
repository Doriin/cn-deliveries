/**
 * Cash a driver hands in, counted by the office. The records say what to expect; what was counted is kept. A shortage stays
 * with the driver until a later handover includes it; a surplus is only written down. Amounts in bani.
 */

/** Whether a count can be saved: a difference needs a word on why. Returns an error key or null. */
export function countProblem(i: { counted: number | null; expected: number; note: string | null }): string | null {
  if (i.counted === null || !Number.isInteger(i.counted) || i.counted < 0) return "invalidAmount";
  if (i.counted !== i.expected && !i.note?.trim()) return "differenceNote";
  return null;
}

/** What is still missing from a handover, bani. */
export const shortage = (h: { amount: number; expected: number }): number => Math.max(0, h.expected - h.amount);
