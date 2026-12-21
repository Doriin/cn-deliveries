"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Button, Field, Input } from "@/components/ui";
import { confirmHandover } from "@/app/actions/courier";
import { baniToInput, formatMDL, parseMDL } from "@/lib/money";

type BtnProps = { variant?: "primary" | "secondary" | "ghost" | "success"; size?: "sm" | "md" | "lg"; className?: string };

/**
 * The office counts a courier's cash: the records give the amount to expect, the office types what it counted. A difference
 * needs a note; a shortage stays with the courier. Guarded on the server against an amount that changed meanwhile.
 */
export function ReceiveCash({ courier, children, ...btn }: { courier: { id: string; name: string; cash: number; short?: number }; children: ReactNode } & BtnProps) {
  const t = useTranslations("cod");
  const ts = useTranslations("shipments");
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [counted, setCounted] = useState("");
  const close = () => dialog.current?.close();
  const open = () => {
    setCounted("");
    dialog.current?.showModal();
  };
  // Empty until the money is counted: a sum already filled in gets confirmed without counting.
  const value = counted.trim() ? parseMDL(counted) : null;
  const diff = value === null ? 0 : value - courier.cash;
  return (
    <>
      <Button type="button" {...btn} onClick={open}>{children}</Button>
      <dialog ref={dialog} className="ui-dialog" aria-labelledby={title}>
        <ActionForm action={confirmHandover} onSuccess={close} className="grid gap-4">
          <input type="hidden" name="courierId" value={courier.id} />
          <input type="hidden" name="expected" value={courier.cash} />
          <div>
            <h2 id={title} className="text-[15px] font-semibold text-slate-900">{t("receiveTitle", { name: courier.name })}</h2>
            <p className="mt-1 text-sm text-slate-600">{t("expectedCash", { amount: formatMDL(courier.cash, { fixed: true }) })}</p>
            {!!courier.short && <p className="mt-0.5 text-sm text-amber-800">{t("shortIncluded", { amount: formatMDL(courier.short, { fixed: true }) })}</p>}
          </div>
          <div className="flex items-end gap-2">
            <Field label={t("counted")} className="flex-1">
              <Input name="counted" inputMode="decimal" autoComplete="off" required value={counted} onChange={(e) => setCounted(e.target.value)} className="text-lg font-semibold tabular-nums" />
            </Field>
            <Button type="button" variant="secondary" aria-pressed={value === courier.cash} onClick={() => setCounted(baniToInput(courier.cash))}>{t("exact")}</Button>
          </div>
          {diff !== 0 && (
            <p className={diff < 0 ? "text-sm font-medium text-red-700" : "text-sm font-medium text-amber-800"} aria-live="polite">
              {diff < 0 ? t("countShort", { amount: formatMDL(-diff, { fixed: true }) }) : t("countOver", { amount: formatMDL(diff, { fixed: true }) })}
            </p>
          )}
          <Field label={diff !== 0 ? t("noteWhy") : t("note")}><Input name="note" autoComplete="off" maxLength={500} required={diff !== 0} /></Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>{ts("cancel")}</Button>
            <SubmitButton variant="success"><CheckCircle2 className="h-4 w-4" aria-hidden />{t("confirmReceived")}</SubmitButton>
          </div>
        </ActionForm>
      </dialog>
    </>
  );
}
