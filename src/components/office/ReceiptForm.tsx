"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { recordReceiptAction } from "@/app/actions/accounts";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Field, Input, Select } from "@/components/ui";
import { baniToInput, formatMDL } from "@/lib/money";

/**
 * Money the client paid us. First what it is for: their debt in the balance (`owed`, bani) or an unpaid monthly invoice. An
 * invoice is paid whole and leaves the balance alone.
 */
export function ReceiptForm({ clientId, owed, invoices }: { clientId: string; owed: number; invoices: { id: string; month: string; amount: number }[] }) {
  const t = useTranslations("account");
  const [target, setTarget] = useState(owed > 0 ? "balance" : (invoices[0]?.id ?? ""));
  if (!target) return <p className="text-sm text-slate-600">{t("receiptNothing")}</p>;
  const debt = target === "balance";
  return (
    <>
      <ActionForm action={recordReceiptAction} className="flex flex-wrap items-end gap-4">
        <input type="hidden" name="clientId" value={clientId} />
        <Field label={t("receiptFor")} className="w-full sm:w-80">
          <Select name="for" value={target} onChange={(e) => setTarget(e.target.value)}>
            {owed > 0 && <option value="balance">{t("receiptForBalance", { amount: formatMDL(owed) })}</option>}
            {invoices.length > 0 && (
              <optgroup label={t("receiptInvoices")}>
                {invoices.map((i) => <option key={i.id} value={i.id}>{t("receiptForInvoice", { month: i.month, amount: formatMDL(i.amount) })}</option>)}
              </optgroup>
            )}
          </Select>
        </Field>
        {debt && (
          <>
            <Field label={t("amount")} className="w-full sm:w-40"><Input name="amount" inputMode="decimal" autoComplete="off" required defaultValue={baniToInput(owed)} className="w-full tabular-nums" /></Field>
            <Field label={t("method")} className="w-full sm:w-56">
              <Select name="method" defaultValue="TRANSFER">
                <option value="TRANSFER">{t("receiptMethods.TRANSFER")}</option>
                <option value="CASH">{t("receiptMethods.CASH")}</option>
              </Select>
            </Field>
            <Field label={t("note")} className="w-full sm:w-56 sm:flex-1"><Input name="note" autoComplete="off" maxLength={500} /></Field>
          </>
        )}
        <SubmitButton variant="secondary">{t(debt ? "receiptButton" : "receiptInvoiceButton")}</SubmitButton>
      </ActionForm>
      <p className="mt-3 text-sm text-slate-600">{t(debt ? "receiptHint" : "receiptInvoiceHint")}</p>
    </>
  );
}
