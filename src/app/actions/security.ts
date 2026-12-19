"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { homeOf, securityDue, twoStepRequired } from "@/lib/auth";
import { clientIp } from "@/lib/device";
import { clearFailures, pauseFor, recordFailure } from "@/lib/loginFailures";
import { passwordProblem } from "@/lib/passwords";
import { seal, unseal } from "@/lib/seal";
import { currentSession, endSessions } from "@/lib/sessions";
import { checkTotp, newTotpSecret } from "@/lib/totp";
import type { FormState } from "@/components/ActionForm";

/** The security page: a user's own password, two-step verification and signed-in devices. */

async function me() {
  const session = await currentSession();
  if (!session) redirect("/login");
  return session;
}

/** Checks the user's own password, counted like a sign-in so a borrowed phone cannot guess it. Returns an error key or null. */
async function checkPassword(user: { email: string; passwordHash: string }, password: string): Promise<string | null> {
  const ip = clientIp(await headers());
  if (await pauseFor(user.email, ip)) return "tooManyTries";
  if (await bcrypt.compare(password, user.passwordHash)) {
    await clearFailures(user.email);
    return null;
  }
  await recordFailure(user.email, ip);
  return "wrongPassword";
}

/**
 * The answer after a change. When the page was a required stop (`wasDue`) and nothing more is due, the user goes on to
 * their own app; otherwise the page stays and shows what is left.
 */
async function done(userId: string, message: string, wasDue: boolean): Promise<FormState> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  revalidatePath("/security");
  if (securityDue(user)) return { ok: true, message, nextPath: "/security" };
  return wasDue ? { ok: true, message, nextPath: homeOf(user.role) } : { ok: true, message };
}

export async function changeOwnPassword(_: FormState, form: FormData): Promise<FormState> {
  const { id: sessionId, user } = await me();
  const t = await getTranslations("security");
  const current = String(form.get("current") ?? "");
  const next = String(form.get("password") ?? "");
  if (next !== String(form.get("confirm") ?? "")) return { error: "passwordsDiffer" };
  const wrong = await checkPassword(user, current);
  if (wrong) return { error: wrong };
  if (next === current) return { error: "passwordSame" };
  const problem = passwordProblem(next, user);
  if (problem) return { error: problem };
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10), mustChangePassword: false } });
  // Whoever knew the old password is signed out everywhere else.
  await endSessions(user.id, sessionId);
  return done(user.id, t("password.changed"), securityDue(user));
}

/** Makes a secret for the authenticator app; it counts once a code from the app is confirmed. */
export async function startTwoStep(): Promise<void> {
  const { user } = await me();
  if (user.totpEnabledAt) return;
  await db.user.update({ where: { id: user.id }, data: { totpSecret: seal(newTotpSecret()), totpLastStep: null } });
  revalidatePath("/security");
}

export async function cancelTwoStep(): Promise<void> {
  const { user } = await me();
  if (user.totpEnabledAt) return;
  await db.user.update({ where: { id: user.id }, data: { totpSecret: null } });
  revalidatePath("/security");
}

export async function confirmTwoStep(_: FormState, form: FormData): Promise<FormState> {
  const { id: sessionId, user } = await me();
  const t = await getTranslations("security");
  const secret = unseal(user.totpSecret);
  if (user.totpEnabledAt || !secret) return { error: "codeExpired" };
  const ip = clientIp(await headers());
  if (await pauseFor(user.email, ip)) return { error: "tooManyTries" };
  const step = checkTotp(secret, String(form.get("code") ?? ""), Date.now(), null);
  if (step === null) {
    await recordFailure(user.email, ip);
    return { error: "invalidCode" };
  }
  await db.user.update({ where: { id: user.id }, data: { totpEnabledAt: new Date(), totpLastStep: step } });
  // Devices signed in before only with the password sign in again, now with a code.
  await endSessions(user.id, sessionId);
  return done(user.id, t("twoStep.turnedOn"), securityDue(user));
}

export async function stopTwoStep(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await me();
  const t = await getTranslations("security");
  if (twoStepRequired(user.role)) return { error: "twoStepRequired" };
  const wrong = await checkPassword(user, String(form.get("password") ?? ""));
  if (wrong) return { error: wrong };
  await db.user.update({ where: { id: user.id }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null } });
  return done(user.id, t("twoStep.turnedOff"), false);
}

/** Signs one of the user's other devices out. */
export async function signOutDevice(_: FormState, form: FormData): Promise<FormState> {
  const { id: sessionId, user } = await me();
  const t = await getTranslations("security");
  const id = String(form.get("id") ?? "");
  if (id === sessionId) return { error: "notFound" };
  await db.session.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/security");
  return { ok: true, message: t("devices.signedOut") };
}

export async function signOutOtherDevices(_: FormState): Promise<FormState> {
  const { id: sessionId, user } = await me();
  const t = await getTranslations("security");
  await endSessions(user.id, sessionId);
  revalidatePath("/security");
  return { ok: true, message: t("devices.signedOutAll") };
}
