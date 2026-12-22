"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { passwordProblem } from "@/lib/passwords";
import { currentSession, endSessions } from "@/lib/sessions";
import { bool, int, str } from "@/lib/form";
import { cashHeld } from "@/lib/cash";
import { parseMDL } from "@/lib/money";
import { FINAL_STATUSES } from "@/lib/status";
import { normalizeLocality, normalizePhone } from "@/lib/text";
import { placeLocalities, zoneName } from "@/lib/zones";
import type { FormState } from "@/components/ActionForm";

export async function saveZone(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(["ADMIN"]);
  const id = str(form, "id");
  const nameRo = str(form, "nameRo");
  const basePrice = parseMDL(str(form, "basePrice"));
  const extraPerKg = parseMDL(str(form, "extraPerKg"));
  const volumeRaw = str(form, "volumePrice");
  const volumePrice = volumeRaw === null ? null : parseMDL(volumeRaw);
  if (!nameRo) return { error: "nameRequired" };
  if (basePrice === null || extraPerKg === null || (volumeRaw !== null && volumePrice === null)) return { error: "invalidAmount" };
  const data = {
    nameRo,
    nameRu: str(form, "nameRu") ?? nameRo,
    nameEn: str(form, "nameEn") ?? nameRo,
    basePrice,
    volumePrice,
    extraPerKg,
    includedKg: int(form, "includedKg", 5),
    sortOrder: int(form, "sortOrder", 0),
  };
  // A locality belongs to one zone: typed here, it moves from the other one, once the person confirmed it.
  const known = await db.locality.findMany({ include: { zone: true } });
  const typed = (str(form, "localities") ?? "").split(/[\n,;]+/);
  const { rows, elsewhere } = placeLocalities(typed, known, id, (str(form, "move") ?? "").split("\n"));
  if (elsewhere.length > 0) {
    const locale = await getLocale();
    return { error: "localityElsewhere", details: elsewhere.map((l) => `${l.name}: ${zoneName(l.zone, locale)}`) };
  }
  await db.$transaction(async (tx) => {
    const zone = id
      ? await tx.zone.update({ where: { id }, data })
      : await tx.zone.create({ data: { ...data, code: normalizeLocality(nameRo).replace(/\s+/g, "_").toUpperCase() || `ZONE_${Date.now()}` } });
    await tx.locality.deleteMany({ where: { OR: [{ zoneId: zone.id }, { key: { in: rows.map((r) => r.key) } }] } });
    await tx.locality.createMany({ data: rows.map((r) => ({ ...r, zoneId: zone.id })) });
  });
  revalidatePath("/settings/zones");
  return { ok: true };
}

/**
 * Whether an account can lose its access or its role. Returns an error key or null. Nobody locks themselves out, an admin
 * always remains, and a courier first hands over their parcels and cash.
 */
async function checkAccountChange(me: string, before: { id: string; role: Role; active: boolean }, after: { role: Role; active: boolean }): Promise<string | null> {
  const leavesAdmin = before.role === "ADMIN" && before.active && (after.role !== "ADMIN" || !after.active);
  if (before.id === me && leavesAdmin) return "ownAccount";
  if (leavesAdmin && (await db.user.count({ where: { role: "ADMIN", active: true, id: { not: before.id } } })) === 0) return "lastAdmin";
  const leavesCourier = before.role === "COURIER" && before.active && (after.role !== "COURIER" || !after.active);
  if (leavesCourier) {
    const [open, held] = await Promise.all([
      db.shipment.count({ where: { courierId: before.id, status: { notIn: FINAL_STATUSES } } }),
      cashHeld(before.id),
    ]);
    if (open > 0 || held.has(before.id)) return "courierHasWork";
  }
  return null;
}

export async function saveUser(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser(["ADMIN"]);
  const id = str(form, "id");
  const name = str(form, "name");
  const email = str(form, "email")?.toLowerCase();
  const role = str(form, "role") as Role | null;
  const password = str(form, "password");
  const clientId = role === "CLIENT" ? str(form, "clientId") : null;
  if (!name || !email || !role) return { error: "requiredFields" };
  if (role === "CLIENT" && !clientId) return { error: "clientRequired" };
  if (!id && !password) return { error: "passwordTooShort" };
  const weak = password ? passwordProblem(password, { email, name }) : null;
  if (weak) return { error: weak };
  const phone = str(form, "phone");
  const clash = await db.user.findUnique({ where: { email } });
  if (clash && clash.id !== id) return { error: "emailTaken" };
  const data = {
    name,
    email,
    role,
    phone: phone && normalizePhone(phone),
    active: id ? bool(form, "active") : true,
    clientId,
    // A password the admin chose is only for the first sign-in: the user then picks their own, which nobody else knows.
    ...(password ? { passwordHash: await bcrypt.hash(password, 10), mustChangePassword: id !== me.id } : {}),
  };
  if (id) {
    const before = await db.user.findUnique({ where: { id }, select: { id: true, role: true, active: true } });
    if (!before) return { error: "notFound" };
    const err = await checkAccountChange(me.id, before, data);
    if (err) return { error: err };
    await db.user.update({ where: { id }, data });
    // A new password, a new role or a closed account: the devices signed in until now sign in again (a lost phone, a leaked password).
    if (password || before.role !== data.role || !data.active) await endSessions(id, id === me.id ? (await currentSession())?.id : undefined);
  } else await db.user.create({ data: { ...data, passwordHash: await bcrypt.hash(password!, 10) } });
  revalidatePath("/users");
  if (clientId) revalidatePath(`/clients/${clientId}`);
  return { ok: true };
}

/** The office signs a user out of every device (a lost phone, someone who left). */
export async function signOutUser(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser(["ADMIN"]);
  const id = str(form, "id") ?? "";
  const count = await endSessions(id, id === me.id ? (await currentSession())?.id : undefined);
  revalidatePath("/users");
  return { ok: true, message: (await getTranslations("users"))("signedOut", { count }) };
}

/** Turns off a user's two-step verification when they lost the phone with the app; they sign in again and set it up anew. */
export async function resetTwoStep(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser(["ADMIN"]);
  const id = str(form, "id") ?? "";
  const { count } = await db.user.updateMany({ where: { id, totpEnabledAt: { not: null } }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null } });
  if (!count) return { error: "notFound" };
  await endSessions(id, id === me.id ? (await currentSession())?.id : undefined);
  revalidatePath("/users");
  return { ok: true, message: (await getTranslations("users"))("twoStepReset") };
}
