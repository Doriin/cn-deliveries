import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Alert, PageHeader } from "@/components/ui";
import { requireClient } from "@/lib/auth";
import { db } from "@/lib/db";
import { loadOrderFormData } from "@/lib/portalForm";
import { OrderForm } from "../OrderForm";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal");
  return { title: t("nav.new") };
}

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const { client } = await requireClient();
  const { created } = await searchParams;
  const t = await getTranslations("portal");
  const [data, sent] = await Promise.all([
    loadOrderFormData(client, await getLocale()),
    typeof created === "string" ? db.shipment.findFirst({ where: { trackingNo: created, clientId: client.id }, select: { trackingNo: true } }) : null,
  ]);
  return (
    <>
      <PageHeader title={t("nav.new")} />
      {sent && <div className="mb-5"><Alert kind="success">{t("sent", { tracking: sent.trackingNo })}</Alert></div>}
      <OrderForm {...data} />
    </>
  );
}
