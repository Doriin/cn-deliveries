"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Button, Field, Input, Select } from "@/components/ui";
import { recordPayoutAction } from "@/app/actions/accounts";
import { baniToInput, formatMDL, parseMDL } from "@/lib/money";

/**
 * The office pays a client. The fields start with everything that can be paid now; "Înregistrează" first shows what is
 * about to be recorded (amount, how, where to, what is left) and saves only on a second, deliberate press.
 * Key it by `payable`, so the fields start over after a save.
 */
export function PayoutForm({ clientId, name, iban, payable }: { clientId: string; name: string; iban: string | null; payable: number }) {
  const t = useTranslations("account");
  const te = useTranslations("errors");
  const [amountText, setAmountText] = useState(() => baniToInput(payable));
  const [method, setMethod] = useState<"TRANSFER" | "CASH">("TRANSFER");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const amount = parseMDL(amountText);

  const review = () => {
    if (amount === null || amount <= 0) return setProblem(te("invalidAmount"));
    if (amount > payable) return setProblem(te("payoutTooBig"));
    setProblem(null);
    dialog.current?.showModal();
  };

  return (
    <>
      <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[10rem_14rem_1fr_auto]">
        <Field label={t("amount")}>
          <Input value={amountText} onChange={(e) => setAmountText(e.target.value)} inputMode="decimal" autoComplete="off" aria-invalid={!!problem} className="w-full tabular-nums" />
        </Field>
        <Field label={t("method")}>
          <Select value={method} onChange={(e) => setMethod(e.target.value as "TRANSFER" | "CASH")}>
            <option value="TRANSFER">{t("methods.TRANSFER")}</option>
            <option value="CASH">{t("methods.CASH")}</option>
          </Select>
        </Field>
        <Field label={t("note")}><Input value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" maxLength={500} /></Field>
        <Button type="button" onClick={review}>{t("recordButton")}</Button>
      </div>
      {problem && <p className="mt-2 text-sm font-medium text-red-700" role="alert">{problem}</p>}

      <dialog ref={dialog} className="ui-dialog" aria-labelledby={title}>
        <ActionForm action={recordPayoutAction} onSuccess={() => dialog.current?.close()} className="grid gap-4">
          <input type="hidden" name="clientId" value={clientId} />
          <input type="hidden" name="expected" value={payable} />
          <input type="hidden" name="amount" value={amountText} />
          <input type="hidden" name="method" value={method} />
          <input type="hidden" name="note" value={note} />
          <div>
            <h2 id={title} className="text-[15px] font-semibold text-slate-900">{t("confirmTitle", { name })}</h2>
            <div className="mt-1 text-3xl font-bold tracking-tight text-ink-950 tabular-nums">{formatMDL(amount ?? 0, { fixed: true })}</div>
            <p className="mt-1 text-sm text-slate-700">
              {t(`methods.${method}`)}
              {method === "TRANSFER" && iban && <> · <span className="font-mono">{iban}</span></>}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {amount === payable ? t("confirmWhole") : t("confirmLeft", { amount: formatMDL(payable - (amount ?? 0), { fixed: true }) })}
            </p>
            {note && <p className="mt-1 text-sm text-slate-600">{note}</p>}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>{t("back")}</Button>
            <SubmitButton>{t("confirmButton")}</SubmitButton>
          </div>
        </ActionForm>
      </dialog>
    </>
  );
}
