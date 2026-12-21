"use server";

import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import type { PayoutMethod } from "@prisma/client";
import { requireUser, COURIER_APP_ROLES, OFFICE_ROLES } from "@/lib/auth";
import { cancelEntry, cancelPayout, closeMonth, confirmBankPayments, recordEntry, recordPayout, setStatementPaid } from "@/lib/clientAccounts";
import { getTranslations } from "next-intl/server";
import { int, str } from "@/lib/form";
import { answerOnce, readSend, savedBefore } from "@/lib/formSend";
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
  // A courier pays only the clients the pay screen lists: delivered for lately, or visited today.
  if (user.role === "COURIER") {
    const since = new Date(Date.now() - 30 * 864e5);
    const theirs = await db.shipment.findFirst({
      where: { clientId: input.clientId, courierId: user.id, OR: [{ deliveredAt: { gte: since } }, { status: { in: ["NEW", "CONFIRMED"] } }] },
      select: { id: true },
    });
    if (!theirs) return { error: "notFound" };
  }
  const send = readSend(form, user.id, ["clientId", "amount", "note"]);
  const answer = await answerOnce<FormState>(send, async () => {
    const err = await recordPayout({ ...input, method: "CASH", courierId: user.id, userId: user.id, send });
    return err ? { error: err } : { ok: true };
  }, savedBefore);
  revalidatePath("/courier", "layout");
  return answer;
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

/** The office ticks the card and transfer payments that arrived in the bank. */
export async function confirmBankAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const ids = form.getAll("ids").map(String).filter(Boolean);
  if (ids.length === 0) return { error: "nothingChecked" };
  const count = await confirmBankPayments(ids, user.id);
  revalidatePath("/", "layout");
  const t = await getTranslations("cod");
  return { ok: true, message: t("bankDone", { count }) };
}

/** The office cancels a reimbursement recorded by mistake, with a reason. */
export async function cancelPayoutAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const err = await cancelPayout({ payoutId: str(form, "payoutId") ?? "", reason: str(form, "reason"), userId: user.id });
  if (err) return { error: err };
  revalidatePath("/clients", "layout");
  return { ok: true };
}

/** The office received money from a client: for one of their invoices (`for`: its statement) or for what they owe in the balance. */
export async function recordReceiptAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const clientId = str(form, "clientId") ?? "";
  const invoice = str(form, "for");
  const err =
    invoice && invoice !== "balance"
      ? await setStatementPaid(invoice, true, user.id, clientId)
      : await recordEntry({ clientId, kind: "RECEIPT", amount: parseMDL(str(form, "amount") ?? ""), method: str(form, "method") as PayoutMethod, note: str(form, "note"), userId: user.id });
  revalidatePath("/", "layout");
  return err ? { error: err } : { ok: true };
}

/** The office pays a client back for a lost parcel, in their account. */
export async function recordCompensationAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const shipmentId = str(form, "shipmentId") ?? "";
  const s = await db.shipment.findUnique({ where: { id: shipmentId }, select: { clientId: true } });
  if (!s) return { error: "notFound" };
  const err = await recordEntry({ clientId: s.clientId, kind: "COMPENSATION", amount: parseMDL(str(form, "amount") ?? ""), shipmentId, note: str(form, "note"), userId: user.id });
  revalidatePath(`/shipments/${shipmentId}`);
  revalidatePath(`/clients/${s.clientId}/account`);
  return err ? { error: err } : { ok: true };
}

/** Cancels a payment received or a compensation written by mistake. */
export async function cancelEntryAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const err = await cancelEntry({ entryId: str(form, "entryId") ?? "", reason: str(form, "reason"), userId: user.id });
  revalidatePath("/", "layout");
  return err ? { error: err } : { ok: true };
}

/** Closes the next month for every client and makes their statements. */
export async function closeMonthAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const err = await closeMonth(str(form, "month") ?? "", user.id);
  revalidatePath("/", "layout");
  return err ? { error: err } : { ok: true };
}

/** A statement's invoice was paid, or that is taken back. */
export async function statementPaidAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const err = await setStatementPaid(str(form, "id") ?? "", str(form, "paid") === "1", user.id);
  revalidatePath("/", "layout");
  return err ? { error: err } : { ok: true };
}
