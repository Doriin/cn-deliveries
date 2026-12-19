"use client";

import { useCallback, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Phone } from "lucide-react";
import { ActionForm, type FormState } from "@/components/ActionForm";
import { cx } from "@/components/ui";
import { telHref } from "./tel";

/** CN Deliveries' own number, to call. */
export function CallUs({ phone, className }: { phone: string; className?: string }) {
  const t = useTranslations("portal");
  return (
    <a href={telHref(phone)} className={cx("inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline", className)}>
      <Phone className="h-4 w-4" aria-hidden />{t("callUs")} · <span className="whitespace-nowrap tabular-nums">{phone}</span>
    </a>
  );
}

/** An ActionForm that offers to call us when the order can no longer be changed from the portal. `phone`: the company's. */
export function PortalForm({ action, phone, className, children }: { action: (state: FormState, form: FormData) => Promise<FormState>; phone?: string; className?: string; children: ReactNode }) {
  const [late, setLate] = useState(false);
  const run = useCallback(
    async (state: FormState, form: FormData) => {
      const result = await action(state, form);
      setLate(result.error === "tooLateToChange");
      return result;
    },
    [action],
  );
  // Without a number to offer, the server action goes in as it is, so the form also posts before the page script has loaded.
  return (
    <ActionForm action={phone ? run : action} className={className}>
      {late && phone && <div className="col-span-full basis-full"><CallUs phone={phone} /></div>}
      {children}
    </ActionForm>
  );
}
