"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, Eye, EyeOff, Headset, Store, Truck } from "lucide-react";
import { login, type LoginState } from "@/app/actions/auth";
import { FormPendingContext } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert, Field, Input } from "@/components/ui";
import { DOORS, type Door } from "@/lib/loginDoor";

const ICONS = { client: Store, courier: Truck, dispatcher: Headset } as const;

/** `door`: the way in chosen first (from the address, or the one this device used last). */
export function LoginForm({ door: first }: { door: Door }) {
  const t = useTranslations("login");
  const te = useTranslations("errors");
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const [door, setDoor] = useState(first);
  const [show, setShow] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // The account belongs elsewhere: choose its way in; pressing the button again is enough.
  useEffect(() => {
    if (!state.door || state.step) return;
    setDoor(state.door);
    form.current?.querySelector<HTMLButtonElement>("button[type=submit]")?.focus();
  }, [state]);
  const error = state.error && <Alert>{te(state.error, { door: state.door ? t(`door.${state.door}`) : "", minutes: state.minutes ?? 0 })}</Alert>;

  // Two-step verification: the password was right, the code from the authenticator app comes next.
  if (state.step === "code") {
    return (
      <div className="space-y-5">
        <form action={action} className="space-y-5">
          <input type="hidden" name="stage" value="code" />
          <input type="hidden" name="as" value={door} />
          {error}
          <p className="text-[15px] text-slate-600">{t("codeIntro")}</p>
          <Field label={t("code")}>
            <Input
              name="code" required inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" enterKeyHint="go" autoFocus
              className="!h-12 w-full text-center font-mono text-xl tracking-[0.35em]"
            />
          </Field>
          <SubmitButton size="lg" className="w-full">{t("verify")}</SubmitButton>
        </form>
        <form action={action}>
          <input type="hidden" name="stage" value="back" />
          <button className="mx-auto flex h-10 items-center gap-1.5 rounded-[10px] px-3 text-sm font-medium text-slate-500 transition-colors duration-150 hover:bg-slate-900/5 hover:text-slate-900">
            <ArrowLeft className="h-4 w-4" aria-hidden />{t("otherAccount")}
          </button>
        </form>
      </div>
    );
  }

  return (
    <form
      ref={form}
      action={action}
      className="space-y-5"
      onSubmit={(e) => {
        // Sent by hand so React does not empty the form afterwards: the way in, the email and the password stay as they are.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <FormPendingContext.Provider value={{ pending, submitter: null }}>
        <fieldset>
          <legend className="sr-only">{t("as")}</legend>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            {DOORS.map((d) => {
              const Icon = ICONS[d];
              return (
                <label
                  key={d}
                  className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg text-[15px] font-medium max-[359px]:text-sm text-slate-600 transition-[color,background-color,box-shadow] duration-150 hover:text-slate-900 has-checked:bg-white has-checked:text-ink-950 has-checked:shadow-[0_0_0_1px_var(--d-line),0_1px_2px_rgb(15_23_42/0.08)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600"
                >
                  <input type="radio" name="as" value={d} checked={door === d} onChange={() => setDoor(d)} className="sr-only" />
                  <Icon className="h-4 w-4 shrink-0 max-[359px]:hidden" aria-hidden />
                  {t(`door.${d}`)}
                </label>
              );
            })}
          </div>
          <p className="mt-2.5 text-[15px] text-slate-500" aria-live="polite">{t(`doorHint.${door}`)}</p>
        </fieldset>
        {error}
        <Field label={t("email")}>
          <Input name="email" type="email" inputMode="email" required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus className="!h-12 w-full" />
        </Field>
        <Field label={t("password")}>
          <span className="relative block">
            <Input name="password" type={show ? "text" : "password"} required autoComplete="current-password" enterKeyHint="go" className="!h-12 w-full pr-12" />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? t("hidePassword") : t("showPassword")}
              aria-pressed={show}
              className="absolute right-1 top-1 grid h-10 w-10 place-items-center rounded-lg text-slate-400 transition-colors duration-150 hover:text-slate-700"
            >
              {show ? <EyeOff className="h-[18px] w-[18px]" aria-hidden /> : <Eye className="h-[18px] w-[18px]" aria-hidden />}
            </button>
          </span>
        </Field>
        <SubmitButton size="lg" className="w-full">{t("submit")}</SubmitButton>
      </FormPendingContext.Provider>
    </form>
  );
}
