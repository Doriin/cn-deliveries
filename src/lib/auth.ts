import { redirect } from "next/navigation";
import type { Role, User } from "@prisma/client";
import { db } from "./db";
import { currentSession } from "./sessions";

export const OFFICE_ROLES: Role[] = ["ADMIN", "DISPATCHER"];
/** Admins can open the courier app too (to test or help). */
export const COURIER_APP_ROLES: Role[] = ["COURIER", "ADMIN"];

/** Admins turn on two-step verification before anything else, on the live server (`REQUIRE_ADMIN_2FA=1` to try it locally). */
export const twoStepRequired = (role: Role): boolean => role === "ADMIN" && (process.env.NODE_ENV === "production" || process.env.REQUIRE_ADMIN_2FA === "1");

/** Something to do on the security page before anything else: a password someone else chose, or a missing second step. */
export const securityDue = (u: Pick<User, "role" | "mustChangePassword" | "totpEnabledAt">): boolean =>
  u.mustChangePassword || (twoStepRequired(u.role) && !u.totpEnabledAt);

export async function currentUser() {
  return (await currentSession())?.user ?? null;
}

export async function requireUser(roles?: Role[]) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (securityDue(user)) redirect("/security");
  if (roles && !roles.includes(user.role)) {
    if (user.role === "COURIER") redirect("/courier");
    if (user.role === "CLIENT") redirect("/portal");
    redirect("/forbidden");
  }
  return user;
}

/** The signed-in client user and the company whose portal this is. */
export async function requireClient() {
  const user = await requireUser(["CLIENT"]);
  const client = user.clientId ? await db.client.findUnique({ where: { id: user.clientId } }) : null;
  if (!client?.active) redirect("/forbidden");
  return { user, client };
}

/** Where a user's own app starts. */
export const homeOf = (role: Role): string => (role === "COURIER" ? "/courier" : role === "CLIENT" ? "/portal" : "/");
