import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { revokeShopByOffice, saveShopifyApp } from "@/app/actions/shops";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Card, Field, Input } from "@/components/ui";
import { fmtDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { baseUrl } from "@/lib/shopApi";
import { SHOPIFY_SCOPES } from "@/lib/shopify";
import { ConfirmSubmit } from "../../shipments/[id]/ConfirmSubmit";

const host = (url: string | null) => (url ? url.replace(/^https?:\/\//, "").replace(/\/$/, "") : null);

/** A client's online shops: keys made in the portal, and the Shopify apps the office prepares. */
export async function ShopConnections({ clientId, admin }: { clientId: string; admin: boolean }) {
  const t = await getTranslations("clients");
  const tp = await getTranslations("portal.shops");
  const locale = await getLocale();
  const base = baseUrl(await headers());
  const shops = await db.shopConnection.findMany({ where: { clientId, revokedAt: null }, orderBy: { createdAt: "desc" } });
  return (
    <Card flush title={t("shops")}>
      <p className="px-5 pt-4 text-sm text-slate-500">{t("shopsHint")}{shops.length === 0 && ` ${t("shopsNone")}`}</p>
      {shops.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
          {shops.map((s) => (
            <li key={s.id} className="flex items-start gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-900">
                  {tp(`platform.${s.platform ?? "CUSTOM"}`)}
                  {host(s.shopifyDomain ?? s.shopUrl) && <span className="font-normal text-slate-500"> · {host(s.shopifyDomain ?? s.shopUrl)}</span>}
                </div>
                <div className="text-[13px] text-slate-500">
                  {s.keyHint ? tp("key", { hint: s.keyHint }) + " · " : ""}
                  {s.platform === "SHOPIFY" && !s.shopifyToken ? t("shopifyWaiting") : s.lastUsedAt ? tp("usedAt", { date: fmtDateTime(s.lastUsedAt, locale) }) : tp("neverUsed")}
                </div>
                {s.lastPushError && <div className="mt-1 text-[13px] text-amber-700">{tp("pushError", { error: s.lastPushError })}</div>}
              </div>
              {admin && (
                <ActionForm action={revokeShopByOffice}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="clientId" value={clientId} />
                  <ConfirmSubmit variant="secondary" size="sm" message={tp("disconnectConfirm")}>{tp("disconnect")}</ConfirmSubmit>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
      {admin ? (
        <details key={shops.length} className="group mt-3 border-t border-slate-100 px-5 py-4">
          <summary className="inline-flex items-center gap-1.5 rounded-md text-sm font-semibold text-brand-700 hover:text-brand-800">
            <ChevronRight className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-90" aria-hidden />{t("shopifyNew")}
          </summary>
          <div className="mt-4 space-y-4">
            <p className="text-sm text-slate-600">{t("shopifyUrls", { scopes: SHOPIFY_SCOPES })}</p>
            <dl className="grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-[auto_1fr]">
              <dt className="text-slate-500">{t("shopifyAppUrl")}</dt><dd className="break-all font-mono text-slate-900">{base}/api/shopify</dd>
              <dt className="text-slate-500">{t("shopifyRedirectUrl")}</dt><dd className="break-all font-mono text-slate-900">{base}/api/shopify/callback</dd>
            </dl>
            <ActionForm action={saveShopifyApp}>
              <input type="hidden" name="clientId" value={clientId} />
              <div className="grid gap-x-4 gap-y-5 md:grid-cols-2">
                <Field label={t("shopifyDomain") + " *"} className="md:col-span-2"><Input name="shopifyDomain" required placeholder="exemplu.myshopify.com" autoComplete="off" spellCheck={false} /></Field>
                <Field label={t("shopifyClientId") + " *"}><Input name="shopifyClientId" required autoComplete="off" spellCheck={false} /></Field>
                <Field label={t("shopifyClientSecret") + " *"} hint={t("shopifySecretHint")}><Input name="shopifyClientSecret" type="password" required autoComplete="off" /></Field>
              </div>
              <div className="mt-5 flex justify-end"><SubmitButton>{t("shopifySave")}</SubmitButton></div>
            </ActionForm>
          </div>
        </details>
      ) : <div className="h-4" />}
    </Card>
  );
}
