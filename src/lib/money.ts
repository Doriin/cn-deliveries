/** 10.000.000 MDL: more than any amount here, and still a number the database can hold. */
const MAX_BANI = 1_000_000_000;

/**
 * Parses "12", "12.5", "12,50", "1 200,00" and "1.200,50" (MDL, written the way the app shows it) into bani.
 * A dot followed by exactly three digits is a thousands separator: bani never have three decimals. Returns null when invalid or above `max`:
 * forms with a lower limit of their own pass Infinity and check it themselves.
 */
export function parseMDL(input: string | number | null | undefined, max = MAX_BANI): number | null {
  if (input === null || input === undefined) return null;
  let s = String(input).replace(/\s/g, "").replace(/(mdl|lei|leu)$/i, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, "");
  s = s.replace(",", ".");
  if (s === "") return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const bani = Math.round(parseFloat(s) * 100);
  return bani <= max ? bani : null;
}

/** "1.250 MDL", "1.250,50 MDL". `fixed` always shows two decimals, so amounts in a column line up ("1.250,00 MDL"). */
export function formatMDL(bani: number, opts: { fixed?: boolean } = {}): string {
  const v = bani / 100;
  return `${v.toLocaleString("ro-MD", { minimumFractionDigits: opts.fixed || v % 1 ? 2 : 0, maximumFractionDigits: 2 })} MDL`;
}

/** Bani → plain number string for form inputs, with the decimal comma the app shows everywhere ("60", "12,5"). */
export function baniToInput(bani: number): string {
  return String(bani / 100).replace(".", ",");
}

/** Parses kg ("2", "2.5", "2,5") into grams. */
export function parseKg(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const s = String(input).replace(/\s/g, "").replace(/kg$/i, "").replace(",", ".");
  if (s === "") return 0;
  if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 1000);
}

export function formatKg(grams: number): string {
  return `${(grams / 1000).toLocaleString("ro-MD", { maximumFractionDigits: 3 })} kg`;
}
