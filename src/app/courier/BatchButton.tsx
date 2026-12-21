"use client";

import { startTransition, useActionState, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { courierBatch, type BatchState } from "@/app/actions/courier";
import { guard, useErrorText } from "@/components/courier/guard";
import { outbox } from "@/components/courier/outbox";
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
 */
export function BatchButton({ batch, ids, done, then, quiet, children }: { batch: Batch; ids: string[]; done: string; then?: string; quiet?: boolean; children: ReactNode }) {
  const t = useTranslations("errors");
  const errorText = useErrorText();
  const router = useRouter();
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
      router.refresh();
    } else if (state.ok) {
      vibrate();
      toast.success(done, { id: "batch" });
      if (then) leaveFor(router, then);
    }
    return state;
  }, {});

  return (
    <form
      className="cr-batch"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) {
          const form = new FormData(e.currentTarget);
          startTransition(() => run(form));
        }
      }}
    >
      <input type="hidden" name="batch" value={batch} />
      {ids.map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
      <button className="cr-btn" data-go={quiet ? undefined : ""} disabled={pending} aria-busy={pending}>
        {pending && <Spinner className="h-5 w-5" />}
        {children}
      </button>
    </form>
  );
}
