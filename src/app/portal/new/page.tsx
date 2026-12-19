import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Alert, PageHeader } from "@/components/ui";
import { requireClient } from "@/lib/auth";
import { db } from "@/lib/db";
import { canChange } from "@/lib/portal";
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
    typeof created === "string"
      ? db.shipment.findFirst({ where: { trackingNo: created, clientId: client.id }, select: { id: true, trackingNo: true, recipientName: true, status: true } })
      : null,
  ]);
  return (
    <>
      <PageHeader title={t("nav.new")} />
      {sent && (
        <div className="mb-5">
          <Alert kind="success">
            {t("sent", { tracking: sent.trackingNo, name: sent.recipientName })}
            {canChange(sent.status) && <> <Link href={`/portal/orders/${sent.id}/edit`} className="font-semibold underline underline-offset-2">{t("edit")}</Link></>}
          </Alert>
        </div>
      )}
      {/* A fresh form after each order sent with "send and add another". */}
      <OrderForm key={sent?.id ?? "new"} {...data} draftKey={`cn-order-draft:${client.id}`} phone={process.env.COMPANY_PHONE || undefined} />
    </>
  );
}
