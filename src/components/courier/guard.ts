"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import type { FormState } from "@/components/ActionForm";

/** Errors that mean the parcel changed under the courier: the sheet closes and the screen reloads. */
export const PARCEL_CHANGED = ["notYourParcel", "tooLateToChange", "invalidTransition", "codChanged", "sameStatus", "claimChanged", "notFound", "parcelClosed", "alreadySaved"];

/**
 * A server action that answers `saveFailed` instead of throwing when the phone lost its signal, so the screen and what was
 * typed stay. The server may have saved it all the same: a form that must not be recorded twice carries a one-time key. Navigation (a redirect to the login page) still goes through.
 */
export function guard<S extends FormState>(action: (state: S, form: FormData) => Promise<S>) {
  return async (state: S, form: FormData): Promise<S> => {
    try {
      return await action(state, form);
    } catch (e) {
      unstable_rethrow(e);
      return { error: "saveFailed" } as S;
    }
  };
}

/** An error key in the driver's words ("tu"), falling back to the shared text. */
export function useErrorText() {
  const t = useTranslations("courier.err");
  const te = useTranslations("errors");
  return (key: string) => (t.has(key) ? t(key) : te.has(key) ? te(key) : t("saveFailed"));
}
