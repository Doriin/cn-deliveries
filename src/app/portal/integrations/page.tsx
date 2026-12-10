import type { Metadata } from "next";
import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { ConfirmSubmit } from "@/app/(office)/shipments/[id]/ConfirmSubmit";
import { revokeShop } from "@/app/actions/shops";
import { ActionForm } from "@/components/ActionForm";
import { Card, PageHeader } from "@/components/ui";
import { requireClient } from "@/lib/auth";
import { fmtDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { baseUrl } from "@/lib/shopApi";
import { ConnectShop } from "./ConnectShop";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal.shops");
  return { title: t("title") };
}

const host = (url: string | null) => (url ? url.replace(/^https?:\/\//, "").replace(/\/$/, "") : null);

/** The client links their online shop: a key for the plugin, and the shops already linked. */
export default async function IntegrationsPage() {
  const { client } = await requireClient();
  const t = await getTranslations("portal.shops");
  const locale = await getLocale();
  const shops = await db.shopConnection.findMany({ where: { clientId: client.id, revokedAt: null }, orderBy: { createdAt: "desc" } });
  const apiUrl = `${baseUrl(await headers())}/api/v1`;

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title={t("add")}><ConnectShop apiUrl={apiUrl} /></Card>
        <Card flush title={t("connected")}>
          {shops.length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-500">{t("none")}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {shops.map((s) => {
                const name = host(s.shopifyDomain ?? s.shopUrl);
                return (
                  <li key={s.id} className="flex items-start gap-3 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {s.platform ? t(`platform.${s.platform}`) : t("platform.CUSTOM")}
                        {name && <span className="font-normal text-slate-500"> · {name}</span>}
                      </div>
                      <div className="text-[13px] text-slate-500">
                        {s.keyHint ? t("key", { hint: s.keyHint }) + " · " : ""}
                        {s.lastUsedAt ? t("usedAt", { date: fmtDateTime(s.lastUsedAt, locale) }) : name ? t("neverUsed") : t("waiting")}
                      </div>
                      {s.lastPushError && <div className="mt-1 text-[13px] text-amber-700">{t("pushError", { error: s.lastPushError })}</div>}
                    </div>
                    {s.platform !== "SHOPIFY" && (
                      <ActionForm action={revokeShop}>
                        <input type="hidden" name="id" value={s.id} />
                        <ConfirmSubmit variant="secondary" size="sm" message={t("disconnectConfirm")}>{t("disconnect")}</ConfirmSubmit>
                      </ActionForm>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
