"use server";

import { revalidatePath } from "next/cache";
import type { PayoutMethod } from "@prisma/client";
import { requireUser, COURIER_APP_ROLES, OFFICE_ROLES } from "@/lib/auth";
import { cancelPayout, recordPayout } from "@/lib/clientAccounts";
import { int, str } from "@/lib/form";
import { parseMDL } from "@/lib/money";
import type { FormState } from "@/components/ActionForm";

function parsePayout(form: FormData) {
  const clientId = str(form, "clientId");
  const amount = parseMDL(str(form, "amount") ?? "");
  if (!clientId) return "notFound";
  if (amount === null) return "invalidAmount";
  return { clientId, amount, expected: int(form, "expected", NaN), note: str(form, "note") };
}

/** A courier gives a client the money collected for them. */
export async function payClient(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(COURIER_APP_ROLES);
  const input = parsePayout(form);
  if (typeof input === "string") return { error: input };
  const err = await recordPayout({ ...input, method: "CASH", courierId: user.id, userId: user.id });
  revalidatePath("/courier", "layout");
  return err ? { error: err } : { ok: true };
}

/** The office pays a client, by bank transfer or in cash. */
export async function recordPayoutAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const input = parsePayout(form);
  if (typeof input === "string") return { error: input };
  const method = str(form, "method") as PayoutMethod;
  if (method !== "CASH" && method !== "TRANSFER") return { error: "methodRequired" };
  const err = await recordPayout({ ...input, method, userId: user.id });
  revalidatePath(`/clients/${input.clientId}/account`);
  return err ? { error: err } : { ok: true };
}

/** The office cancels a reimbursement recorded by mistake, with a reason. */
export async function cancelPayoutAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const err = await cancelPayout({ payoutId: str(form, "payoutId") ?? "", reason: str(form, "reason"), userId: user.id });
  if (err) return { error: err };
  revalidatePath("/clients", "layout");
  return { ok: true };
}
