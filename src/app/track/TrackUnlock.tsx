"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle } from "lucide-react";
import { unlockTracking, type UnlockState } from "@/app/actions/track";
import { btnClass, cx } from "@/components/ui";

/** The last 4 digits of the recipient's phone, for someone who has only the tracking number. */
export function TrackUnlock({ trackingNo }: { trackingNo: string }) {
  const t = useTranslations("track");
  const [state, action, pending] = useActionState<UnlockState, FormData>(unlockTracking, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="no" value={trackingNo} />
      {state.error && (
        <p role="alert" className="flex items-start gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {state.error === "tooMany" ? t("checkTooMany", { minutes: state.minutes ?? 15 }) : t("checkNoMatch")}
        </p>
      )}
      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t("checkDigits")}</span>
          <input
            name="digits"
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            minLength={4}
            placeholder="••••"
            autoComplete="off"
            enterKeyHint="go"
            autoFocus
            required
            className="h-13 w-full rounded-2xl border border-slate-300 bg-white px-4 text-center font-mono text-xl font-semibold tracking-[0.5em] text-ink-950 shadow-[0_1px_2px_rgb(12_26_43/0.04)] transition-[border-color,box-shadow] duration-150 placeholder:text-slate-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
          />
        </label>
        <button className={cx(btnClass("primary", "lg"), "shrink-0")} disabled={pending} aria-busy={pending}>{t("checkShow")}</button>
      </div>
    </form>
  );
}
