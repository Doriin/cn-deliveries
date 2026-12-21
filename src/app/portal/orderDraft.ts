/** A new order kept on the client's device until it is sent, so leaving the page does not lose it. */

export const DRAFT_FIELDS = [
  "recipientName", "recipientPhone", "recipientLocality", "recipientAddress", "backupPhone",
  "type", "weightKg", "pieces", "codAmount", "contents", "desiredDate", "senderAddress", "notes",
] as const;
/** `sendKey`: the one-time key the order was sent with, when the answer did not come (`src/lib/sendKey.ts`). */
export type Draft = Partial<Record<(typeof DRAFT_FIELDS)[number] | "sendKey", string>>;

/** What "send and add another" keeps for the next order. */
const KEPT = ["desiredDate", "senderAddress"] as const;
/** Values the form starts with: on their own they are not worth keeping. */
const DEFAULTS: Draft = { type: "PARCEL", pieces: "1" };

function pick(get: (name: string) => unknown, names: readonly (keyof Draft)[]): Draft | null {
  const d: Draft = {};
  for (const name of names) {
    const v = get(name);
    if (typeof v === "string" && v.trim() !== "") d[name] = v;
  }
  return Object.keys(d).some((k) => d[k as keyof Draft] !== DEFAULTS[k as keyof Draft]) ? d : null;
}

/** The order as filled in so far, or null when nothing was. */
export const toDraft = (form: FormData): Draft | null => pick((n) => form.get(n), DRAFT_FIELDS);

/** After "send and add another": the delivery date and pickup address, for the next order. */
export const nextDraft = (form: FormData): Draft | null => pick((n) => form.get(n), KEPT);

/** A kept order as saved by `toDraft`, without a delivery date that has passed. `today`: YYYY-MM-DD. */
export function readDraft(raw: string | null, today: string): Draft | null {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const d = pick((n) => (data as Record<string, unknown>)[n], DRAFT_FIELDS);
  if (d?.desiredDate && d.desiredDate < today) delete d.desiredDate;
  if (!d || !Object.keys(d).length) return null;
  const { sendKey } = data as Draft;
  return typeof sendKey === "string" ? { ...d, sendKey } : d;
}
