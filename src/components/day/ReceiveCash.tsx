"use client";

import { useId, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Button, Field, Input } from "@/components/ui";
import { confirmHandover } from "@/app/actions/courier";
import { formatMDL } from "@/lib/money";

type BtnProps = { variant?: "primary" | "secondary" | "ghost" | "success"; size?: "sm" | "md" | "lg"; className?: string };

/**
 * The office confirms it received a courier's cash: the button asks first, showing the amount to count, with room for a note.
 * Guarded on the server against an amount that changed meanwhile.
 */
export function ReceiveCash({ courier, children, ...btn }: { courier: { id: string; name: string; cash: number }; children: ReactNode } & BtnProps) {
  const t = useTranslations("cod");
  const ts = useTranslations("shipments");
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const close = () => dialog.current?.close();
  return (
    <>
      <Button type="button" {...btn} onClick={() => dialog.current?.showModal()}>{children}</Button>
      <dialog ref={dialog} className="ui-dialog" aria-labelledby={title}>
        <ActionForm action={confirmHandover} onSuccess={close} className="grid gap-4">
          <input type="hidden" name="courierId" value={courier.id} />
          <input type="hidden" name="expected" value={courier.cash} />
          <div>
            <h2 id={title} className="text-[15px] font-semibold text-slate-900">{t("receiveTitle", { name: courier.name })}</h2>
            <div className="mt-1 text-3xl font-bold tracking-tight text-ink-950 tabular-nums">{formatMDL(courier.cash, { fixed: true })}</div>
            <p className="mt-1 text-sm text-slate-600">{t("heldHint")}</p>
          </div>
          <Field label={t("note")}><Input name="note" autoComplete="off" maxLength={500} /></Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>{ts("cancel")}</Button>
            <SubmitButton variant="success"><CheckCircle2 className="h-4 w-4" aria-hidden />{t("confirmReceived")}</SubmitButton>
          </div>
        </ActionForm>
      </dialog>
    </>
  );
}
