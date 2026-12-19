import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import type { User } from "@prisma/client";
import { db } from "./db";
import { clientIp } from "./device";
import { cookieOptions, SESSION_COOKIE, SESSION_DAYS, signSession, verifySession } from "./session";

/** Signed-in devices: one Session row each. Removing a row signs that device out at its next request. */

/** `lastSeenAt` is written at most this often, not on every page. */
const SEEN_EVERY_MS = 5 * 60_000;

/** Signs the user in on this device: a new session row and its cookie. */
export async function startSession(user: Pick<User, "id" | "role" | "name">): Promise<void> {
  const h = await headers();
  const now = Date.now();
  const id = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date(now) } } }),
    db.session.create({
      data: { id, userId: user.id, expiresAt: new Date(now + SESSION_DAYS * 864e5), userAgent: h.get("user-agent")?.slice(0, 300) ?? null, ip: clientIp(h) },
    }),
  ]);
  (await cookies()).set(SESSION_COOKIE, await signSession({ uid: user.id, role: user.role, name: user.name, sid: id }), cookieOptions);
}

/** This device's session with its user, or null when it was signed out, ran out, or the account is off. */
export async function currentSession() {
  const token = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!token) return null;
  const session = await db.session.findUnique({ where: { id: token.sid }, include: { user: true } });
  const now = Date.now();
  if (!session || session.userId !== token.uid || session.expiresAt.getTime() <= now || !session.user.active) return null;
  if (now - session.lastSeenAt.getTime() > SEEN_EVERY_MS) {
    await db.session.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
  }
  return session;
}

/** Signs this device out. */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (token) await db.session.deleteMany({ where: { id: token.sid } });
  jar.delete(SESSION_COOKIE);
}

/** Signs a user out everywhere, or everywhere but `keep` (the device asking). */
export async function endSessions(userId: string, keep?: string): Promise<number> {
  const { count } = await db.session.deleteMany({ where: { userId, ...(keep ? { id: { not: keep } } : {}) } });
  return count;
}
