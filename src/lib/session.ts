import { SignJWT, jwtVerify } from "jose";
import type { Role } from "@prisma/client";

/** The signed cookies. Kept free of the database so the middleware can read them; `currentUser()` checks the session row. */

export const SESSION_COOKIE = "cn_session";
/** Between the password and the code of two-step verification. */
export const PENDING_COOKIE = "cn_2fa";
export const SESSION_DAYS = 14;
const MAX_AGE = 60 * 60 * 24 * SESSION_DAYS;
const PENDING_MAX_AGE = 5 * 60;

/** `sid`: the Session row this cookie stands for. */
export type SessionPayload = { uid: string; role: Role; name: string; sid: string };

function key() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(s);
}

export async function signSession(p: SessionPayload): Promise<string> {
  return new SignJWT({ ...p, typ: "session" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(key());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (payload.typ !== "session" || typeof payload.sid !== "string" || typeof payload.uid !== "string") return null;
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

/** The password was right and the code is still to come. */
export async function signPending(uid: string): Promise<string> {
  return new SignJWT({ uid, typ: "2fa" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${PENDING_MAX_AGE}s`).sign(key());
}

export async function verifyPending(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return payload.typ === "2fa" && typeof payload.uid === "string" ? payload.uid : null;
  } catch {
    return null;
  }
}

export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: MAX_AGE,
};

export const pendingCookieOptions = { ...cookieOptions, maxAge: PENDING_MAX_AGE };
