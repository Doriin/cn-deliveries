"use client";

import { useActionState, useEffect, useState, startTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { payClient } from "@/app/actions/accounts";
import type { FormState } from "@/components/ActionForm";
import { Alert, Button, Input, Spinner } from "@/components/ui";
import { splitPayout } from "@/lib/accounts";
import { baniToInput, formatMDL, parseMDL } from "@/lib/money";
import { Sheet } from "./Sheet";

/** Who is paid and how much they are owed, bani. */
export type Payee = { id: string; name: string; balance: number };

/**
 * Where a courier types the cash they give a client. Keep it mounted after the client is paid (only `open` changes),
 * otherwise the confirmation is lost. `cash` is what the courier holds, bani.
 */
export function PaySheet({ client, cash, open, onOpenChange, onPaid }: { client: Payee | null; cash: number; open: boolean; onOpenChange: (open: boolean) => void; onPaid?: () => void }) {
  const t = useTranslations("courier");
  const [state, run, pending] = useActionState<FormState, FormData>(payClient, {});
  // Errors from an earlier attempt must not show up on a freshly opened form.
  const [seen, setSeen] = useState<FormState>(state);
  useEffect(() => {
    if (!open) setSeen(state);
  }, [open, state]);

  useEffect(() => {
    if (!state.ok) return;
    try {
      navigator.vibrate?.(30);
    } catch {}
    toast.success(t("payDone", { name: client?.name ?? "" }));
    onOpenChange(false);
    onPaid?.();
    // A new state object arrives after every submit, so this runs once per save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && onOpenChange(o)} locked={pending} title={client?.name} closeLabel={t("close")}>
      {client && <PayForm key={client.id} client={client} cash={cash} pending={pending} error={state !== seen ? state.error : undefined} onSubmit={(fd) => startTransition(() => run(fd))} />}
    </Sheet>
  );
}

function PayForm({ client, cash, pending, error, onSubmit }: { client: Payee; cash: number; pending: boolean; error?: string; onSubmit: (fd: FormData) => void }) {
  const t = useTranslations("courier");
  const te = useTranslations("errors");
  const [value, setValue] = useState("");
  const amount = parseMDL(value) ?? 0;
  const tooBig = amount > client.balance;
  const valid = amount > 0 && !tooBig;
  const { fromCash, fromOffice } = splitPayout(amount, cash);

  return (
    <form className="cr-form" onSubmit={(e) => { e.preventDefault(); if (valid && !pending) onSubmit(new FormData(e.currentTarget)); }}>
      <input type="hidden" name="clientId" value={client.id} />
      <input type="hidden" name="expected" value={client.balance} />
      <div className="cr-amount">
        <span>{t("payOwed")}</span>
        <b>{formatMDL(client.balance)}</b>
      </div>
      <div>
        <label className="cr-label" htmlFor="pay-amount">{t("payAmount")}</label>
        <div className="flex gap-2">
          <Input id="pay-amount" name="amount" inputMode="decimal" autoComplete="off" enterKeyHint="done" required readOnly={pending} value={value} onChange={(e) => setValue(e.target.value)} className="cr-field cr-field-num flex-1 min-w-0" />
          <Button type="button" variant="secondary" disabled={pending} className="!h-12" onClick={() => setValue(baniToInput(client.balance))}>{t("payAll")}</Button>
        </div>
      </div>
      {valid && (
        <dl className="cr-dl" aria-live="polite">
          <dt>{t("payFromCash")}</dt><dd className="text-right tabular-nums">{formatMDL(fromCash)}</dd>
          {fromOffice > 0 && <><dt>{t("payFromOffice")}</dt><dd className="text-right tabular-nums">{formatMDL(fromOffice)}</dd></>}
          <dt>{t("payLeft")}</dt><dd className="text-right tabular-nums">{formatMDL(client.balance - amount)}</dd>
        </dl>
      )}
      {tooBig ? <Alert>{te("payoutTooBig")}</Alert> : error && <Alert>{te(error)}</Alert>}
      <Button type="submit" size="lg" disabled={pending || !valid} aria-busy={pending} className="cr-go cr-confirm">
        {pending && <Spinner className="h-5 w-5" />}
        <span className="truncate">{valid ? t("payConfirm", { amount: formatMDL(amount) }) : t("payClient")}</span>
      </Button>
    </form>
  );
}
