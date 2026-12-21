import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { LogOut, Monitor, ShieldCheck, Smartphone } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { cancelTwoStep, changeOwnPassword, confirmTwoStep, signOutDevice, signOutOtherDevices, startTwoStep, stopTwoStep } from "@/app/actions/security";
import { ActionForm } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { SignOut } from "@/components/courier/SignOut";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { Logo } from "@/components/Logo";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert, BackLink, Badge, Card, Field, Input, btnClass } from "@/components/ui";
import { COURIER_APP_ROLES, homeOf, twoStepRequired } from "@/lib/auth";
import { fmtDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { deviceLabel } from "@/lib/device";
import { MIN_PASSWORD } from "@/lib/passwords";
import { qrSvg } from "@/lib/labels";
import { unseal } from "@/lib/seal";
import { currentSession } from "@/lib/sessions";
import { groupSecret, otpauthUrl } from "@/lib/totp";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("security");
  return { title: t("title") };
}

/** One page for every account: the password, two-step verification and the devices signed in. */
export default async function SecurityPage() {
  const session = await currentSession();
  if (!session) redirect("/login");
  const { user } = session;
  const [t, locale, devices] = await Promise.all([
    getTranslations("security"),
    getLocale(),
    db.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } }),
  ]);
  const home = homeOf(user.role);
  const required = twoStepRequired(user.role);
  const mustChange = user.mustChangePassword;
  const needsTwoStep = required && !user.totpEnabledAt;
  const secret = user.totpEnabledAt ? null : unseal(user.totpSecret);
  const others = devices.filter((d) => d.id !== session.id);

  return (
    <main className="mx-auto w-full max-w-xl px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8">
      <div className="flex items-center justify-between">
        <Link href={home} aria-label="CN Deliveries"><Logo /></Link>
        <LocaleSwitcher />
      </div>
      {!mustChange && !needsTwoStep && <BackLink href={home} className="mt-6">{t("back")}</BackLink>}
      <h1 className="mt-6 text-[28px] font-bold tracking-tight text-ink-950">{t("title")}</h1>
      <p className="mt-1 text-[15px] text-slate-500">{user.name} · {user.email}</p>

      {(mustChange || needsTwoStep) && (
        <div className="mt-5"><Alert kind="info">{mustChange ? t("mustChange") : t("mustTwoStep")}</Alert></div>
      )}

      <div className="mt-6 space-y-6">
        <Card title={t("password.title")}>
          <ActionForm action={changeOwnPassword} className="space-y-5">
            {/* For password managers: which account the new password belongs to. */}
            <input type="email" name="username" autoComplete="username" value={user.email} readOnly hidden />
            <Field label={t(mustChange ? "password.given" : "password.current")}>
              <Input name="current" type="password" required autoComplete="current-password" className="w-full" />
            </Field>
            <Field label={t("password.new")} hint={t("password.hint", { min: MIN_PASSWORD })}>
              <Input name="password" type="password" required minLength={MIN_PASSWORD} autoComplete="new-password" className="w-full" />
            </Field>
            <Field label={t("password.confirm")}>
              <Input name="confirm" type="password" required minLength={MIN_PASSWORD} autoComplete="new-password" className="w-full" />
            </Field>
            <div className="flex justify-end"><SubmitButton>{t("password.save")}</SubmitButton></div>
          </ActionForm>
        </Card>

        {!mustChange && (
          <Card title={t("twoStep.title")} actions={user.totpEnabledAt && <Badge className="bg-emerald-50 text-emerald-800"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />{t("twoStep.badge")}</Badge>}>
            {user.totpEnabledAt ? (
              <div className="space-y-4">
                <p className="text-[15px] text-slate-600">{t("twoStep.on", { date: fmtDateTime(user.totpEnabledAt, locale) })}</p>
                {required ? (
                  <p className="text-sm text-slate-500">{t("twoStep.requiredNote")}</p>
                ) : (
                  <ActionForm action={stopTwoStep} className="flex flex-wrap items-end gap-3">
                    <Field label={t("twoStep.stopWith")} className="min-w-0 flex-1">
                      <Input name="password" type="password" required autoComplete="current-password" className="w-full" />
                    </Field>
                    <SubmitButton variant="secondary">{t("twoStep.stop")}</SubmitButton>
                  </ActionForm>
                )}
              </div>
            ) : secret ? (
              <ol className="space-y-5 text-[15px] text-slate-700">
                <li><b className="text-slate-900">1.</b> {t("twoStep.step1")}</li>
                <li>
                  <b className="text-slate-900">2.</b> {t("twoStep.step2")}
                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    <div className="h-44 w-44 shrink-0 rounded-lg bg-white p-2 ring-1 ring-slate-900/10 [&>svg]:h-full [&>svg]:w-full" role="img" aria-label={t("twoStep.qr")}
                      dangerouslySetInnerHTML={{ __html: qrSvg(otpauthUrl(user.email, secret)) }} />
                    <div className="min-w-0">
                      <p className="text-sm text-slate-500">{t("twoStep.manual")}</p>
                      <p className="mt-1 break-all font-mono text-[15px] font-semibold tracking-wide text-slate-900">{groupSecret(secret)}</p>
                      <CopyButton value={secret} className="-ml-2 mt-1" />
                    </div>
                  </div>
                </li>
                <li>
                  <b className="text-slate-900">3.</b> {t("twoStep.step3")}
                  <ActionForm action={confirmTwoStep} className="mt-3 flex flex-wrap items-end gap-3">
                    <Field label={t("twoStep.code")} className="w-40">
                      <Input name="code" required inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" className="w-full text-center font-mono text-lg tracking-[0.3em]" />
                    </Field>
                    <SubmitButton>{t("twoStep.confirm")}</SubmitButton>
                  </ActionForm>
                </li>
                {!needsTwoStep && (
                  <li className="list-none">
                    <form action={cancelTwoStep}><button className={btnClass("ghost", "sm")}>{t("twoStep.cancel")}</button></form>
                  </li>
                )}
              </ol>
            ) : (
              <div className="space-y-4">
                <p className="text-[15px] text-slate-600">{t("twoStep.off")}</p>
                <form action={startTwoStep}><SubmitButton>{t("twoStep.start")}</SubmitButton></form>
              </div>
            )}
          </Card>
        )}

        {!mustChange && (
          <Card flush title={t("devices.title")}>
            <ul className="divide-y divide-slate-100">
              {devices.map((d) => {
                const label = deviceLabel(d.userAgent) || t("devices.unknown");
                const Icon = /iPhone|Android|iPad/.test(label) ? Smartphone : Monitor;
                const here = d.id === session.id;
                return (
                  <li key={d.id} className="flex items-center gap-3 px-5 py-3">
                    <Icon className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                        {label}{here && <Badge className="bg-brand-50 text-brand-800">{t("devices.this")}</Badge>}
                      </div>
                      <div className="text-[13px] text-slate-500">
                        {t("devices.seen", { when: fmtDateTime(d.lastSeenAt, locale) })}{d.ip && d.ip !== "unknown" ? ` · ${d.ip}` : ""}
                      </div>
                    </div>
                    {!here && (
                      <ActionForm action={signOutDevice}>
                        <input type="hidden" name="id" value={d.id} />
                        <SubmitButton variant="ghost" size="sm">{t("devices.signOut")}</SubmitButton>
                      </ActionForm>
                    )}
                  </li>
                );
              })}
            </ul>
            {others.length > 1 && (
              <div className="border-t border-slate-100 px-5 py-3">
                <ActionForm action={signOutOtherDevices}><SubmitButton variant="secondary" size="sm">{t("devices.signOutAll", { count: others.length })}</SubmitButton></ActionForm>
              </div>
            )}
          </Card>
        )}

        {COURIER_APP_ROLES.includes(user.role) ? (
          <div className="flex flex-col items-center gap-2">
            <SignOut user={user.id} className={btnClass("ghost")} errorClass="text-center text-sm font-medium text-red-700"><LogOut className="h-4 w-4" aria-hidden />{t("logout")}</SignOut>
          </div>
        ) : (
          <form action={logout} className="flex justify-center">
            <button className={btnClass("ghost")}><LogOut className="h-4 w-4" aria-hidden />{t("logout")}</button>
          </form>
        )}
      </div>
    </main>
  );
}
