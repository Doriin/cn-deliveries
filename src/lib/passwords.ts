/** What a new password must be, and how sign-in slows down after wrong guesses. Pure rules. */

export const MIN_PASSWORD = 10;
/** bcrypt reads only the first 72 bytes: a longer password would not be what it seems. */
export const MAX_PASSWORD_BYTES = 72;

/** Passwords people pick first, here and everywhere. Compared without case, spaces or dashes. */
const COMMON = [
  "1234567890", "12345678910", "0123456789", "0987654321", "1111111111", "1234512345", "qwertyuiop", "qwerty1234", "asdfghjkl1",
  "password12", "password123", "parola1234", "parola12345", "parolanoua1", "iloveyou12", "abcdefghij", "abcd123456", "a1b2c3d4e5",
  "moldova123", "chisinau123", "chisinau2026", "cndeliveries", "cndelivery1", "cndeliveries1", "curier12345", "livrare1234", "admin12345",
  "administrator", "welcome123", "letmein1234", "000000000000",
];

const squash = (s: string) => s.toLowerCase().replace(/[\s._-]/g, "");

/** Why a new password is refused (an error key), or null when it is fine. */
export function passwordProblem(password: string, about: { email?: string | null; name?: string | null } = {}): string | null {
  if (password.length < MIN_PASSWORD) return "passwordTooShort";
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) return "passwordTooLong";
  const p = squash(password);
  if (new Set(p).size <= 2) return "passwordTooWeak";
  if (COMMON.includes(p) || (/^\d+$/.test(p) && isRun(p))) return "passwordTooWeak";
  const local = squash(about.email?.split("@")[0] ?? "");
  if (local.length >= 4 && p.includes(local)) return "passwordTooWeak";
  const words = (about.name ?? "").split(/\s+/).map(squash).filter((w) => w.length >= 4);
  if (words.some((w) => p === w || p.replace(/\d+$/, "") === w)) return "passwordTooWeak";
  return null;
}

/** Digits counting up or down: 1234567890, 9876543210. */
function isRun(digits: string): boolean {
  let up = true;
  let down = true;
  for (let i = 1; i < digits.length; i++) {
    const d = (Number(digits[i]) - Number(digits[i - 1]) + 10) % 10;
    if (d !== 1) up = false;
    if (d !== 9) down = false;
  }
  return up || down;
}

export const LOGIN_WINDOW_MS = 15 * 60_000;
/** Wrong passwords or codes for one email within the window. */
export const MAX_FAILURES_PER_EMAIL = 5;
/** Wrong tries from one address within the window, whatever the email (an office shares one address). */
export const MAX_FAILURES_PER_IP = 30;

/**
 * Minutes until sign-in opens again, or 0. `times`: the failures within the window, newest first. Sign-in opens when the
 * oldest failure that counts leaves the window.
 */
export function minutesToWait(times: Date[], limit: number, now: number): number {
  if (times.length < limit) return 0;
  const opens = times[limit - 1]!.getTime() + LOGIN_WINDOW_MS;
  return opens > now ? Math.ceil((opens - now) / 60_000) : 0;
}
