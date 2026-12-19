import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { saveUser } from "@/app/actions/settings";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, Card, Field, Input } from "@/components/ui";
import { MIN_PASSWORD } from "@/lib/passwords";

type Props = {
  client: { id: string; contactName: string | null; phone: string | null };
  users: { id: string; name: string; email: string; active: boolean }[];
  /** Only admins create accounts. */
  admin: boolean;
};

/** Who can sign in to the client portal for this client. */
export async function PortalAccess({ client, users, admin }: Props) {
  const t = await getTranslations("clients");
  const tu = await getTranslations("users");
  return (
    <Card flush title={t("portal")} actions={admin && <Link href="/users" className="text-sm font-medium text-brand-700 hover:underline">{t("portalUsers")}</Link>}>
      <p className="px-5 pt-4 text-sm text-slate-500">{t("portalHint")}{users.length === 0 && ` ${t("portalNone")}`}</p>
      {users.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
          {users.map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-900">{u.name}</div>
                <div className="truncate text-[13px] text-slate-500">{u.email}</div>
              </div>
              {!u.active && <Badge className="bg-slate-100 text-slate-500">{tu("inactive")}</Badge>}
            </li>
          ))}
        </ul>
      )}
      {admin ? (
        // A new account resets the form and closes it.
        <details key={users.length} className="group mt-3 border-t border-slate-100 px-5 py-4" open={users.length === 0}>
          <summary className="inline-flex items-center gap-1.5 rounded-md text-sm font-semibold text-brand-700 hover:text-brand-800">
            <ChevronRight className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-90" aria-hidden />{t("portalNew")}
          </summary>
          <div className="mt-4">
            <ActionForm action={saveUser}>
              <input type="hidden" name="role" value="CLIENT" />
              <input type="hidden" name="clientId" value={client.id} />
              <div className="grid gap-x-4 gap-y-5 md:grid-cols-2">
                <Field label={tu("name") + " *"}><Input name="name" required autoComplete="off" defaultValue={client.contactName ?? ""} /></Field>
                <Field label={tu("phone")}><Input name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="+373 69 123 456" defaultValue={client.phone ?? ""} /></Field>
                <Field label={tu("email") + " *"}><Input name="email" type="email" required autoComplete="off" spellCheck={false} /></Field>
                <Field label={tu("password") + " *"} hint={tu("passwordHint", { min: MIN_PASSWORD })}><Input name="password" type="password" minLength={MIN_PASSWORD} required autoComplete="new-password" /></Field>
              </div>
              <div className="mt-5 flex justify-end"><SubmitButton>{t("portalCreate")}</SubmitButton></div>
            </ActionForm>
          </div>
        </details>
      ) : <div className="h-4" />}
    </Card>
  );
}
