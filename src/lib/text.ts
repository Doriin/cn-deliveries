/** Lowercase, strip diacritics and common Moldovan locality prefixes, collapse spaces. */
export function normalizeLocality(input: string): string {
  return input
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/^(mun\.?|or\.?|s\.?|sat(ul)?|com\.?|comuna|oras(ul)?|municipiul|г\.?|с\.?)\s+/u, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Moldovan numbers in one format: "+373 69 123 456". Accepts 069123456, 69123456, +37369123456, 373 69 123 456,
 * +373 069 123 456. Anything else (foreign numbers, extensions, a number with a digit missing) is kept as typed.
 */
export function normalizePhone(input: string): string {
  const raw = input.trim().replace(/\s+/g, " ");
  const digits = raw.replace(/\D/g, "");
  let local: string | null = null;
  if (digits.length === 11 && digits.startsWith("373")) local = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("3730")) local = digits.slice(4);
  else if (digits.length === 9 && digits.startsWith("0")) local = digits.slice(1);
  else if (digits.length === 8 && !raw.startsWith("+")) local = digits;
  // A Moldovan number never starts with 0 after the country code: "06912345" is 069 123 45 with a digit missing.
  if (!local || local.startsWith("0")) return raw;
  return `+373 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`;
}

/** A Moldovan IBAN (MD, 24 characters, valid check digits) without spaces, or null. */
export function normalizeIban(input: string): string | null {
  const iban = input.replace(/[\s-]+/g, "").toUpperCase();
  if (!/^MD\d{2}[A-Z0-9]{20}$/.test(iban)) return null;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of moved) {
    const n = ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of n) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1 ? iban : null;
}

/** For searching while typing: lowercase, without diacritics, single spaces. "Ștefan  Vodă" → "stefan voda". */
export function foldText(input: string): string {
  return input.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}
