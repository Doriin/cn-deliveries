"use client";

import { startTransition, useActionState, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { courierBatch, type BatchState } from "@/app/actions/courier";
import { guard, useErrorText } from "@/components/courier/guard";
import { reloadUnderSheet } from "@/components/courier/history";
import { outbox } from "@/components/courier/outbox";
import { Sheet } from "@/components/courier/Sheet";
import { SignFields, useMissing, type Signed } from "@/components/courier/SignFields";
import { Spinner } from "@/components/ui";
import type { Batch } from "@/lib/courier";
import { vibrate } from "@/lib/vibrate";
import { leaveFor } from "./BackLink";

const save = guard(courierBatch);

/** Something the driver already did with one of these parcels goes to the office first; the list is then not the same any more. */
const batchAction: typeof save = async (state, form) => {
  const ids = form.getAll("ids");
  if (!outbox.state().steps.some((s) => s.state === "unsent" && ids.includes(s.parcel))) return save(state, form);
  await outbox.flush();
  return outbox.state().steps.some((s) => s.state === "unsent" && ids.includes(s.parcel)) ? { error: "sendFirst" } : { ok: true, changed: true };
};

/**
 * One tap for several parcels. `ids` are the ones on the screen, so a parcel added meanwhile is not touched.
 * `done` is said once it is saved; `then` is where the courier goes next (else the screen stays, reloaded).
 * `sign`: some of them are given back to their client, who signs for them first (`name`: who signed last time).
 */
export function BatchButton({ batch, ids, done, then, quiet, sign, children }: { batch: Batch; ids: string[]; done: string; then?: string; quiet?: boolean; sign?: { title: string; name: string }; children: ReactNode }) {
  const t = useTranslations("errors");
  const tc = useTranslations("courier");
  const errorText = useErrorText();
  const missingIn = useMissing();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Until the driver types a name, the last one known is offered: it may have come after this screen opened (cash left first).
  const [typed, setTyped] = useState<Signed | null>(null);
  const signed = typed ?? { receivedBy: sign?.name ?? "", signature: null };
  const said = useRef({ t, errorText, done, then, router });
  said.current = { t, errorText, done, then, router };
  // The answer is handled as it arrives, not after the screen redraws: the saved group (and this button) may be gone by then.
  const [, run, pending] = useActionState<BatchState, FormData>(async (prev, form) => {
    const state = await batchAction(prev, form);
    const { t, errorText, done, then, router } = said.current;
    if (state.error) toast.error(errorText(state.error), { id: "batch" });
    else if (state.changed) {
      // The courier stays to see what is left.
      toast.error(t("someParcelsChanged"), { id: "batch" });
      reloadUnderSheet(router);
      setOpen(false);
    } else if (state.ok) {
      vibrate();
      toast.success(done, { id: "batch" });
      if (then) leaveFor(router, then);
    }
    return state;
  }, {});

  const send = () => {
    if (pending) return;
    const form = new FormData();
    form.set("batch", batch);
    for (const id of ids) form.append("ids", id);
    if (sign) {
      form.set("receivedBy", signed.receivedBy.trim());
      form.set("signature", signed.signature ?? "");
    }
    startTransition(() => run(form));
  };
  const missing = sign ? missingIn(signed) : null;

  return (
    <div className="cr-batch">
      <button type="button" className="cr-btn" data-go={quiet ? undefined : ""} disabled={pending} aria-busy={pending} onClick={() => (sign ? setOpen(true) : send())}>
        {pending && !open && <Spinner className="h-5 w-5" />}
        {children}
      </button>
      {sign && (
        <Sheet open={open} onOpenChange={(o) => !pending && setOpen(o)} locked={pending} title={sign.title} closeLabel={tc("close")}>
          <form className="cr-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!missing) send(); }}>
            <SignFields value={signed} onChange={setTyped} pending={pending} />
            <button className="cr-btn" data-go disabled={pending || !!missing} aria-busy={pending}>
              {pending && <Spinner className="h-5 w-5" />}
              {children}
            </button>
            {missing && <p className="cr-hint" aria-live="polite">{missing}</p>}
          </form>
        </Sheet>
      )}
    </div>
  );
}
