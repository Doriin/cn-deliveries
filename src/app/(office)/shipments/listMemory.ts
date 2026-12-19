/** The shipments list remembers its last tab and filters: the menu link opens it as it was left, and a parcel's back link returns to it. */
export const LIST_COOKIE = "shipments-list";

const KEYS = ["status", "q", "client", "courier", "from", "to", "page"] as const;

/** The saved list address, rebuilt from known filters only. */
export function savedQuery(raw: string | undefined): string {
  if (!raw) return "";
  const from = new URLSearchParams(raw);
  const out = new URLSearchParams();
  for (const k of KEYS) {
    const v = from.get(k);
    if (v) out.set(k, v);
  }
  return out.toString();
}
