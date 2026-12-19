import { db } from "./db";
import { LOGIN_WINDOW_MS, MAX_FAILURES_PER_EMAIL, MAX_FAILURES_PER_IP, minutesToWait } from "./passwords";

/** Wrong passwords and codes: at sign-in, and when a signed-in user confirms with their password. */

/** Minutes until this email and this address may try again, 0 when they may now. */
export async function pauseFor(email: string, ip: string): Promise<number> {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const select = { createdAt: true } as const;
  const [byEmail, byIp] = await Promise.all([
    db.loginFailure.findMany({ where: { email, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: MAX_FAILURES_PER_EMAIL, select }),
    db.loginFailure.findMany({ where: { ip, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: MAX_FAILURES_PER_IP, select }),
  ]);
  const now = Date.now();
  return Math.max(minutesToWait(byEmail.map((f) => f.createdAt), MAX_FAILURES_PER_EMAIL, now), minutesToWait(byIp.map((f) => f.createdAt), MAX_FAILURES_PER_IP, now));
}

export const recordFailure = (email: string, ip: string) => db.loginFailure.create({ data: { email, ip } });

/** After a right answer: this email starts again from zero; tries older than a day go for everyone. */
export const clearFailures = (email: string) =>
  db.loginFailure.deleteMany({ where: { OR: [{ email }, { createdAt: { lt: new Date(Date.now() - 864e5) } }] } });
