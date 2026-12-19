import { getTranslations } from "next-intl/server";
import { ChevronDown, ShieldCheck, UserPlus } from "lucide-react";
import Link from "next/link";
import type { Client, User } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, Card, Field, Input, LinkButton, PageHeader, btnClass, cx } from "@/components/ui";
import { resetTwoStep, saveUser, signOutUser } from "@/app/actions/settings";
import { MIN_PASSWORD } from "@/lib/passwords";
import { RoleFields } from "./RoleFields";

const ROLES = ["ADMIN", "DISPATCHER", "COURIER", "CLIENT"] as const;
const ROLE_TONE: Record<string, string> = {
  ADMIN: "bg-brand-50 text-brand-800", DISPATCHER: "bg-sky-50 text-sky-800", COURIER: "bg-accent-100 text-amber-900", CLIENT: "bg-slate-100 text-slate-700",
};
const AVATAR: Record<string, string> = {
  ADMIN: "bg-brand-600 text-white", DISPATCHER: "bg-sky-600 text-white", COURIER: "bg-accent-500 text-ink-950", CLIENT: "bg-slate-200 text-slate-700",
};
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

async function UserForm({ user, clients }: { user?: User; clients: Client[] }) {
  const t = await getTranslations("users");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  return (
    <ActionForm action={saveUser}>
      {user && <input type="hidden" name="id" value={user.id} />}
      <div className="grid gap-x-4 gap-y-5 md:grid-cols-3">
        <Field label={t("name") + " *"}><Input name="name" required autoComplete="off" defaultValue={user?.name} /></Field>
        <Field label={t("email") + " *"}><Input name="email" type="email" required autoComplete="off" spellCheck={false} defaultValue={user?.email} /></Field>
        <Field label={t("phone")}><Input name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="+373 69 123 456" defaultValue={user?.phone ?? ""} /></Field>
        <RoleFields
          roles={ROLES.map((r) => ({ value: r, label: tn(`role.${r}`) }))}
          clients={clients.map((c) => ({ id: c.id, name: c.name }))}
          role={user?.role ?? "COURIER"}
          clientId={user?.clientId ?? ""}
          labels={{ role: t("role"), client: t("client") }}
        />
        <Field label={user ? t("newPassword") : t("password") + " *"} hint={t("passwordHint", { min: MIN_PASSWORD })}>
          <Input name="password" type="password" minLength={MIN_PASSWORD} required={!user} autoComplete="new-password" />
        </Field>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3">
        {user ? (
          <label className="flex min-h-10 items-center gap-2.5 text-sm font-medium text-slate-700"><input type="checkbox" name="active" defaultChecked={user.active} /> {t("active")}</label>
        ) : <span />}
        <span className="flex items-center gap-2">
          {!user && <Link href="/users" className={btnClass("ghost")}>{t("cancel")}</Link>}
          <SubmitButton>{user ? tc("save") : t("create")}</SubmitButton>
        </span>
      </div>
    </ActionForm>
  );
}

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  await requireUser(["ADMIN"]);
  const adding = (await searchParams).new !== undefined;
  const t = await getTranslations("users");
  const tn = await getTranslations("nav");
  const [users, clients] = await Promise.all([
    db.user.findMany({
      orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }],
      include: { client: { select: { name: true } }, _count: { select: { sessions: { where: { expiresAt: { gt: new Date() } } } } } },
    }),
    db.client.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="max-w-4xl">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={!adding && <LinkButton href="/users?new"><UserPlus className="h-4 w-4" aria-hidden />{t("new")}</LinkButton>}
      />
      <div className="space-y-5">
        {adding && (
          <Card title={t("new")}>
            {/* A new key after each account created, so the form starts empty for the next one. */}
            <UserForm key={users.length} clients={clients} />
          </Card>
        )}

        <div className="divide-y divide-slate-100 rounded-[var(--d-r-box)] bg-white shadow-card ring-1 ring-slate-900/5">
          {users.map((u) => (
            <details key={u.id} className="group first:rounded-t-[var(--d-r-box)] last:rounded-b-[var(--d-r-box)]">
              <summary className="flex items-center gap-3 px-5 py-3 transition-colors duration-150 hover:bg-slate-50 group-first:rounded-t-[var(--d-r-box)] group-last:rounded-b-[var(--d-r-box)] group-open:bg-slate-50 group-open:group-last:rounded-b-none">
                <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold", u.active ? AVATAR[u.role] : "bg-slate-100 text-slate-400")} aria-hidden>{initials(u.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className={cx("block truncate text-sm font-semibold", u.active ? "text-slate-900" : "text-slate-500")}>{u.name}</span>
                  <span className="block truncate text-[13px] text-slate-600">{[u.email, u.phone].filter(Boolean).join(", ")}</span>
                </span>
                {u.client && <span className="hidden max-w-40 truncate text-[13px] text-slate-600 sm:block">{u.client.name}</span>}
                {!u.active && <Badge className="bg-slate-100 text-slate-500">{t("inactive")}</Badge>}
                {u.totpEnabledAt && <span className="hidden text-emerald-700 sm:inline" title={t("twoStepOn")}><ShieldCheck className="h-4 w-4" aria-label={t("twoStepOn")} /></span>}
                <Badge className={u.active ? ROLE_TONE[u.role] : "bg-slate-100 text-slate-500"}>{tn(`role.${u.role}`)}</Badge>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ease-out group-open:rotate-180" aria-hidden />
              </summary>
              <div className="border-t border-slate-100 bg-slate-50/60 p-5 group-last:rounded-b-[var(--d-r-box)]">
                <UserForm user={u} clients={clients} />
                <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200/70 pt-4 text-sm text-slate-600">
                  <span className="mr-auto">
                    {t("devices", { count: u._count.sessions })}
                    {" · "}{u.totpEnabledAt ? t("twoStepOn") : t("twoStepOff")}
                    {u.mustChangePassword && <>{" · "}{t("mustChange")}</>}
                  </span>
                  {u._count.sessions > 0 && (
                    <ActionForm action={signOutUser}>
                      <input type="hidden" name="id" value={u.id} />
                      <SubmitButton variant="secondary" size="sm">{t("signOut")}</SubmitButton>
                    </ActionForm>
                  )}
                  {u.totpEnabledAt && (
                    <ActionForm action={resetTwoStep}>
                      <input type="hidden" name="id" value={u.id} />
                      <SubmitButton variant="ghost" size="sm">{t("resetTwoStep")}</SubmitButton>
                    </ActionForm>
                  )}
                </div>
              </div>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
