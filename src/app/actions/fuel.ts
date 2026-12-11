"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { parseLiters } from "@/lib/company";
import { str } from "@/lib/form";
import { parseMDL } from "@/lib/money";
import { saveImageFile } from "@/lib/uploads";
import type { FormState } from "@/components/ActionForm";

/** A driver filled up and sends the receipt. Fuel is paid with the company card, so their cash does not change. */
export async function addRefuel(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(COURIER_APP_ROLES);
  const vehicle = await db.vehicle.findFirst({ where: { id: str(form, "vehicleId") ?? "", active: true }, select: { id: true } });
  if (!vehicle) return { error: "vehicleRequired" };
  const photo = form.get("photo");
  if (!photo || typeof photo === "string" || photo.size === 0) return { error: "receiptPhotoRequired" };
  const milliliters = parseLiters(str(form, "liters"));
  if (milliliters === null) return { error: "invalidLiters" };
  const amount = parseMDL(str(form, "amount"));
  if (!amount) return { error: "invalidAmount" };
  let photoPath: string | null;
  try {
    photoPath = await saveImageFile(photo, "fuel");
  } catch {
    return { error: "invalidFile" };
  }
  await db.refuel.create({ data: { vehicleId: vehicle.id, driverId: user.id, milliliters, amount, photoPath } });
  revalidatePath("/courier/fuel");
  revalidatePath("/company", "layout");
  return { ok: true };
}
