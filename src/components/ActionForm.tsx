"use client";

import { createContext, useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter, unstable_rethrow } from "next/navigation";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { getRedirectTypeFromError, getURLFromRedirectError } from "next/dist/client/components/redirect";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Alert } from "./ui";

export type FormState = {
  error?: string;
  ok?: boolean;
  message?: string;
  /** Listed under the error, e.g. the tracking numbers that failed in a bulk change. */
  details?: string[];
  /** Page to open after a successful save. */
  nextPath?: string;
};

/** Lets a SubmitButton inside an ActionForm know the form is saving, and whether it was the button pressed. */
export const FormPendingContext = createContext<{ pending: boolean; submitter: string | null }>({ pending: false, submitter: null });

/** The fields React adds so the form also works before the page script has loaded. */
const withoutActionFields = (fd: FormData) => {
  for (const k of [...fd.keys()]) if (k.startsWith("$ACTION")) fd.delete(k);
  return fd;
};

/**
 * Form bound to a server action. Keeps field values on error (no automatic reset) and disables inputs while saving,
 * and after a save that opens another page, until that page is shown. Errors stay next to the form; success is a short
 * toast so the page doesn't jump. Pressed before the page script has loaded, the browser posts it to the action itself.
 */
export function ActionForm({
  action,
  onSuccess,
  doneMessage,
  children,
  className,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  onSuccess?: () => void;
  /** Said when the save opens another page (e.g. "The client was created."), so the move is not a surprise. */
  doneMessage?: string;
  children: ReactNode;
  className?: string;
}) {
  const [served, nativeAction] = useActionState(action, {});
  const [state, setState] = useState<FormState>(served);
  const [saving, startSaving] = useTransition();
  const [pressed, setPressed] = useState<string | null>(null);
  const router = useRouter();
  const te = useTranslations("errors");
  const tc = useTranslations("common");
  const alert = useRef<HTMLDivElement>(null);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    if (state.nextPath) {
      const path = state.nextPath;
      startSaving(() => router.push(path));
      return;
    }
    if (state.ok) {
      // Sent before the page's scripts were ready: the answer came with the page itself.
      if (state === served) toast.success(state.message ?? tc("saved"), { position: "bottom-right" });
      onSuccess?.();
    }
    if (state.error) alert.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    // A new state object arrives after every submit, so this runs once per save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form
      action={nativeAction}
      className={className}
      aria-busy={saving}
      onSubmit={(e) => {
        e.preventDefault();
        if (saving) return;
        const form = e.currentTarget;
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        // Buttons marked data-native open their own address (e.g. formAction to a GET route that prints labels).
        if (submitter?.dataset.native) {
          const query = new URLSearchParams();
          for (const [k, v] of withoutActionFields(new FormData(form))) if (typeof v === "string" && v) query.append(k, v);
          window.open(`${submitter.formAction}?${query}`, submitter.formTarget || "_self");
          return;
        }
        const fd = withoutActionFields(new FormData(form));
        if (submitter?.name) fd.set(submitter.name, submitter.value);
        setPressed(submitter?.name ? `${submitter.name}=${submitter.value}` : null);
        // Navigations started here belong to this transition, so the form stays disabled until the next page is shown.
        startSaving(async () => {
          let next: FormState;
          try {
            next = await action(latest.current, fd);
          } catch (err) {
            if (isRedirectError(err)) {
              const url = getURLFromRedirectError(err);
              if (doneMessage) toast.success(doneMessage, { position: "bottom-right" });
              startSaving(() => (getRedirectTypeFromError(err) === "replace" ? router.replace(url) : router.push(url)));
              return;
            }
            unstable_rethrow(err);
            // A dropped connection or an answer that is not the action's: nothing was saved, the fields stay as typed.
            next = { error: "notSent" };
          }
          if (next.nextPath) {
            const path = next.nextPath;
            if (doneMessage) toast.success(doneMessage, { position: "bottom-right" });
            startSaving(() => router.push(path));
            return;
          }
          // Said here, not once the form shows the answer: a saved row often leaves the list, and its form with it.
          if (next.ok) toast.success(next.message ?? tc("saved"), { position: "bottom-right" });
          startSaving(() => setState(next));
        });
      }}
    >
      <fieldset disabled={saving} className="contents">
        {state.error && (
          <div ref={alert} className="col-span-full mb-3 basis-full scroll-mt-20">
            <Alert>
              {te(state.error)}
              {!!state.details?.length && (
                <ul className="mt-1 grid gap-0.5 text-[13px] font-normal">
                  {state.details.map((d) => <li key={d}>{d}</li>)}
                </ul>
              )}
            </Alert>
          </div>
        )}
        <FormPendingContext.Provider value={{ pending: saving, submitter: pressed }}>{children}</FormPendingContext.Provider>
      </fieldset>
    </form>
  );
}
