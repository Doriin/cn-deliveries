"use client";

import { useTranslations } from "next-intl";
import { SignaturePad } from "@/components/SignaturePad";

export type Signed = { receivedBy: string; signature: string | null };

/** What is still missing, in the driver's words, or null. */
export function useMissing() {
  const t = useTranslations("courier");
  return (v: Signed) => (!v.receivedBy.trim() ? t("needName") : v.signature ? null : t("needSign"));
}

/** Who takes the cash or the return from the driver: their name and signature, both needed (`checkSigned()`). */
export function SignFields({ value, onChange, pending }: { value: Signed; onChange: (v: Signed) => void; pending: boolean }) {
  const t = useTranslations("courier");
  return (
    <>
      <label>
        <span>{t("receivedBy")}</span>
        <input className="cr-input" value={value.receivedBy} onChange={(e) => onChange({ ...value, receivedBy: e.target.value })} readOnly={pending} maxLength={120} autoComplete="off" autoCapitalize="words" enterKeyHint="done" />
      </label>
      <SignaturePad initial={value.signature} onChange={(signature) => onChange({ ...value, signature })} clearLabel={t("clear")} hint={t("signHere")} />
    </>
  );
}
