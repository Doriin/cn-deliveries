"use client";

import { useActionState, useEffect, useState, startTransition } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { payClient } from "@/app/actions/accounts";
import type { FormState } from "@/components/ActionForm";
import { Spinner } from "@/components/ui";
import { useSendKey } from "@/components/useSendKey";
import { guard, useErrorText } from "./guard";
import { splitPayout } from "@/lib/accounts";
import { baniToInput, formatMDL, parseMDL } from "@/lib/money";
import { SEND_KEY } from "@/lib/sendKey";
import { vibrate } from "@/lib/vibrate";
import { Sheet } from "./Sheet";
import { SignFields, useMissing, type Signed } from "./SignFields";

const payAction = guard(payClient);

/** `balance`: what may be paid to the client now (card and transfer money waiting for the bank left out), bani. `receiver`: who signed for them last time. */
export type Payee = { id: string; name: string; balance: number; receiver: string };

/**
 * Where a courier types the cash they give a client, and whoever takes it signs. Keep it mounted after the client is paid (only `open` changes),
 * otherwise the confirmation is lost. `cash` is what the courier holds, bani.
 */
export function PaySheet({ client, cash, open, onOpenChange, onPaid }: { client: Payee | null; cash: number; open: boolean; onOpenChange: (open: boolean) => void; onPaid?: () => void }) {
  const t = useTranslations("courier");
  const [state, run, pending] = useActionState<FormState, FormData>(payAction, {});
  // A new balance on the screen is a new payment: the driver saw what the last one changed.
  const sendKey = useSendKey(`${client?.id} ${client?.balance}`);
  // Errors from an earlier attempt must not show up on a freshly opened form.
  const [seen, setSeen] = useState<FormState>(state);
  useEffect(() => {
    if (!open) setSeen(state);
  }, [open, state]);
  const [signing, setSigning] = useState(false);
  useEffect(() => {
    if (!open) setSigning(false);
  }, [open]);

  useEffect(() => {
    if (state.ok || state.error === "alreadySaved") sendKey.renew();
    if (!state.ok) return;
    vibrate();
    toast.success(t("payDone", { name: client?.name ?? "" }));
    onOpenChange(false);
    onPaid?.();
    // A new state object arrives after every submit, so this runs once per save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !pending && onOpenChange(o)}
      locked={pending}
      title={signing ? t("signCash") : client?.name}
      closeLabel={t("close")}
      leading={signing && <button type="button" aria-label={t("back")} disabled={pending} onClick={() => setSigning(false)} className="cr-ib"><ArrowLeft aria-hidden /></button>}
    >
      {client && <PayForm key={client.id} client={client} cash={cash} signing={signing} onSign={() => setSigning(true)} pending={pending} error={state !== seen ? state.error : undefined} onSubmit={(fd) => { fd.set(SEND_KEY, sendKey.get()); startTransition(() => run(fd)); }} />}
    </Sheet>
  );
}

/** The rows keep their place while the amount is typed ("—" until it is valid); a problem takes the last row's place. */
function PayForm({ client, cash, signing, onSign, pending, error, onSubmit }: { client: Payee; cash: number; signing: boolean; onSign: () => void; pending: boolean; error?: string; onSubmit: (fd: FormData) => void }) {
  const t = useTranslations("courier");
  const errorText = useErrorText();
  const [value, setValue] = useState(() => (cash > 0 ? baniToInput(Math.min(cash, client.balance)) : ""));
  const [signed, setSigned] = useState<Signed>({ receivedBy: client.receiver, signature: null });
  const missing = useMissing()(signed);
  const parsed = parseMDL(value);
  const amount = parsed ?? 0;
  const tooBig = amount > client.balance;
  const valid = amount > 0 && !tooBig;
  const { fromCash, fromOffice } = splitPayout(amount, cash);
  const money = (bani: number) => (valid ? formatMDL(bani) : "—");
  const problem = tooBig ? errorText("payoutTooBig") : value.trim() && parsed === null ? errorText("invalidAmount") : error ? errorText(error) : null;

  if (signing) {
    const send = () => {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ clientId: client.id, expected: String(client.balance), amount: value, receivedBy: signed.receivedBy.trim(), signature: signed.signature ?? "" })) fd.set(k, v);
      onSubmit(fd);
    };
    return (
      <form key="sign" className="cr-form" noValidate onSubmit={(e) => { e.preventDefault(); if (valid && !missing && !pending) send(); }}>
        <dl className="cr-dl" data-flat>
          <div data-sum><dt>{client.name}</dt><dd>{money(amount)}</dd></div>
        </dl>
        <SignFields value={signed} onChange={setSigned} pending={pending} />
        {problem && <p className="cr-error" role="alert">{problem}</p>}
        <button className="cr-btn" data-go disabled={pending || !valid || !!missing} aria-busy={pending}>
          {pending && <Spinner className="h-5 w-5" />}
          {t("payConfirm", { amount: formatMDL(amount) })}
        </button>
        {missing && <p className="cr-hint" aria-live="polite">{missing}</p>}
      </form>
    );
  }

  return (
    <form key="amount" className="cr-form" noValidate onSubmit={(e) => { e.preventDefault(); if (valid) onSign(); }}>
      <label>
        <span>{t("payAmount")}</span>
        <input className="cr-input" data-big name="amount" inputMode="decimal" autoComplete="off" enterKeyHint="done" value={value} aria-invalid={!!problem} onChange={(e) => setValue(e.target.value)} />
      </label>
      <dl className="cr-dl" data-flat aria-live="polite">
        <div><dt>{t("payOwed")}</dt><dd>{formatMDL(client.balance)}</dd></div>
        <div><dt>{t("payFromCash")}</dt><dd>{money(fromCash)}</dd></div>
        <div><dt>{t("payFromOffice")}</dt><dd>{money(fromOffice)}</dd></div>
        {problem ? (
          <div role="alert"><dt className="cr-error">{problem}</dt><dd /></div>
        ) : (
          <div><dt>{t("payLeft")}</dt><dd>{money(client.balance - amount)}</dd></div>
        )}
      </dl>
      <button className="cr-btn" data-go disabled={!valid}>{t("continue")}</button>
    </form>
  );
}
