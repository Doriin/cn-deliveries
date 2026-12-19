import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Secrets kept in the database encrypted (AES-256-GCM): Shopify app secrets and tokens, authenticator secrets.
 * "v2" values use ENCRYPTION_KEY, which is required on the live server and is not SESSION_SECRET, so the session secret can be
 * changed after a leak without losing these. "v1" values (key from SESSION_SECRET, ":shopify" label) are still opened, and still
 * written on a dev machine without ENCRYPTION_KEY. Changing ENCRYPTION_KEY makes the stored values unreadable.
 */
const keys = {
  v1: () => createHash("sha256").update(`${process.env.SESSION_SECRET ?? ""}:shopify`).digest(),
  v2: () => createHash("sha256").update(`${process.env.ENCRYPTION_KEY ?? ""}:seal`).digest(),
};

function writeVersion(): keyof typeof keys {
  if (process.env.ENCRYPTION_KEY) return "v2";
  if (process.env.NODE_ENV === "production") throw new Error("ENCRYPTION_KEY is not set");
  return "v1";
}

export function seal(text: string): string {
  const v = writeVersion();
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keys[v](), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [v, iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function unseal(sealed: string | null): string | null {
  if (!sealed) return null;
  const [v, iv, tag, body] = sealed.split(".");
  if ((v !== "v1" && v !== "v2") || !iv || !tag || !body) return null;
  if (v === "v2" && !process.env.ENCRYPTION_KEY) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", keys[v](), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
