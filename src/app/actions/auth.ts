"use server";

import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@prisma/client";
import { db } from "@/lib/db";
import { currentUser, securityDue } from "@/lib/auth";
import { clientIp } from "@/lib/device";
import { clearFailures, pauseFor, recordFailure } from "@/lib/loginFailures";
import { unseal } from "@/lib/seal";
import { PENDING_COOKIE, pendingCookieOptions, signPending, verifyPending } from "@/lib/session";
import { endSession, startSession } from "@/lib/sessions";
import { checkTotp } from "@/lib/totp";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { DOOR_COOKIE, DOOR_HOME, canEnter, homeDoor, isDoor, type Door } from "@/lib/loginDoor";

/**
 * `step: "code"`: the password was right and two-step verification asks for the code.
 * `door`: the way this account comes in, when it tried another one.
 */
export type LoginState = { error?: string; minutes?: number; step?: "code"; door?: Door };

/** Compared when the email has no account, so a wrong email takes as long to answer as a wrong password. */
const NO_ACCOUNT_HASH = "$2b$10$eubZXN1FuOW8uEhZKw962O4msLGDuHp78epKlaGCfDyo8wpEPzIB6";

/** The way in asked for on the form, or the account's own. */
const doorOf = (user: User, form: FormData): Door => {
  const asked = form.get("as");
  return isDoor(asked) ? asked : homeDoor(user.role);
};

async function signIn(user: User, door: Door): Promise<never> {
  await clearFailures(user.email);
  await startSession(user);
  const jar = await cookies();
  if (isLocale(user.locale)) jar.set(LOCALE_COOKIE, user.locale, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  jar.set(DOOR_COOKIE, door, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  redirect(securityDue(user) ? "/security" : DOOR_HOME[door]);
}

/** The sign-in form: the password, then the code when two-step verification is on. */
export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const jar = await cookies();
  const ip = clientIp(await headers());
  const stage = form.get("stage");

  if (stage === "back") {
    jar.delete(PENDING_COOKIE);
    return {};
  }

  if (stage === "code") {
    const uid = await verifyPending(jar.get(PENDING_COOKIE)?.value);
    const user = uid ? await db.user.findUnique({ where: { id: uid } }) : null;
    if (!user || !user.active || !user.totpEnabledAt) {
      jar.delete(PENDING_COOKIE);
      return { error: "codeExpired" };
    }
    const minutes = await pauseFor(user.email, ip);
    if (minutes) return { step: "code", error: "tooManyAttempts", minutes };
    const secret = unseal(user.totpSecret);
    const step = secret ? checkTotp(secret, String(form.get("code") ?? ""), Date.now(), user.totpLastStep) : null;
    // Only the request that moves the last used step forward signs in: the same code cannot open two sessions.
    const taken = step !== null && (await db.user.updateMany({ where: { id: user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } })).count > 0;
    if (!taken) {
      await recordFailure(user.email, ip);
      return { step: "code", error: "invalidCode" };
    }
    jar.delete(PENDING_COOKIE);
    const door = doorOf(user, form);
    return signIn(user, canEnter(user.role, door) ? door : homeDoor(user.role));
  }

  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const password = String(form.get("password") ?? "");
  const minutes = await pauseFor(email, ip);
  if (minutes) return { error: "tooManyAttempts", minutes };
  const user = await db.user.findUnique({ where: { email } });
  const right = await bcrypt.compare(password, user?.passwordHash ?? NO_ACCOUNT_HASH);
  if (!user || !user.active || !right) {
    await recordFailure(email, ip);
    return { error: "invalidCredentials" };
  }
  const door = doorOf(user, form);
  if (!canEnter(user.role, door)) return { error: "loginWrongDoor", door: homeDoor(user.role) };
  if (user.totpEnabledAt && user.totpSecret) {
    jar.set(PENDING_COOKIE, await signPending(user.id), pendingCookieOptions);
    return { step: "code", door };
  }
  return signIn(user, door);
}

export async function logout() {
  await endSession();
  redirect("/login");
}

export async function setLocale(form: FormData) {
  const locale = form.get("locale");
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  const user = await currentUser();
  if (user) await db.user.update({ where: { id: user.id }, data: { locale } });
}
