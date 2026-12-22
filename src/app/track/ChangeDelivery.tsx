"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarClock, Check, MessageSquare } from "lucide-react";
import { changeDelivery } from "@/app/actions/track";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Button, Field, Input, Select, Textarea, btnClass, cx } from "@/components/ui";
import { RECIPIENT_NOTE_MAX, type RecipientField } from "@/lib/recipientChange";

type Props = {
  trackingNo: string;
  trackKey: string;
  /** What can still be changed; null: nothing any more, it was changed too many times. */
  may: "all" | "note" | null;
  /** The last delivery failed: asks at once when to come back. */
  failed: boolean;
  days: { value: string; label: string }[];
  planned: string | null;
  locality: string | null;
  /** What they changed before. The page never shows the address or the message themselves. */
  noted: RecipientField[];
};

/** The recipient moves the delivery to another day or address, or leaves the driver a message. */
export function ChangeDelivery({ trackingNo, trackKey, may, failed, days, planned, locality, noted }: Props) {
  const t = useTranslations("track");
  const [open, setOpen] = useState(failed);
  const all = may === "all";
  const title = t(failed ? "changeRetry" : all ? "changeTitle" : "changeNote");
  const mentions = noted.length > 0 && (
    <p className="flex items-start gap-2 text-sm text-slate-600">
      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
      {t("changeNoted", { what: noted.map((f) => t(`noted.${f}`)).join(", ") })}
    </p>
  );

  if (!may || !open) {
    return (
      <section className="space-y-3 rounded-3xl bg-white p-5 shadow-card ring-1 ring-slate-900/5 sm:px-7">
        {mentions}
        {may ? (
          <button type="button" className={cx(btnClass("secondary", "lg"), "w-full")} onClick={() => setOpen(true)}>
            {all ? <CalendarClock className="h-5 w-5" aria-hidden /> : <MessageSquare className="h-5 w-5" aria-hidden />}
            {t(all ? "changeOpen" : "changeNoteOpen")}
          </button>
        ) : (
          <p className="text-sm text-slate-600">{t("changeLimit")}</p>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-slate-900/5 sm:px-7">
      <h2 className="mb-4 text-[17px] font-semibold text-slate-900">{title}</h2>
      {mentions && <div className="mb-4">{mentions}</div>}
      <ActionForm action={changeDelivery} onSuccess={() => setOpen(false)} className="grid gap-4">
        <input type="hidden" name="no" value={trackingNo} />
        <input type="hidden" name="k" value={trackKey} />
        {all && (
          <>
            <Field label={t("changeDay")}>
              <Select name="day" defaultValue="" className="h-12 w-full text-base">
                <option value="">{planned && !failed ? t("changeDayKeep", { day: planned }) : t("changeDayAny")}</option>
                {days.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </Select>
            </Field>
            {locality && (
              <Field label={t("changeAddress", { locality })} hint={t("changeAddressHint")}>
                <Input name="address" maxLength={300} autoComplete="street-address" placeholder={t("changeAddressPlaceholder")} className="h-12 w-full text-base" />
              </Field>
            )}
          </>
        )}
        <Field label={all ? t("changeNote") : <span className="sr-only">{t("changeNote")}</span>} hint={noted.includes("recipientNote") ? t("changeNoteAgain") : undefined}>
          <Textarea name="note" rows={2} maxLength={RECIPIENT_NOTE_MAX} placeholder={t("changeNotePlaceholder")} className="w-full text-base" />
        </Field>
        <div className="flex gap-2">
          <SubmitButton size="lg" className="flex-1">{t("changeSend")}</SubmitButton>
          <Button type="button" variant="ghost" size="lg" onClick={() => setOpen(false)}>{t("changeCancel")}</Button>
        </div>
      </ActionForm>
    </section>
  );
}
