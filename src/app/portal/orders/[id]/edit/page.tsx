import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { requireClient } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateInput } from "@/lib/form";
import { canChange } from "@/lib/portal";
import { loadOrderFormData } from "@/lib/portalForm";
import { OrderForm } from "../../../OrderForm";

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { client } = await requireClient();
  const { id } = await params;
  const t = await getTranslations("portal");
  const s = await db.shipment.findFirst({ where: { id, clientId: client.id } });
  if (!s) notFound();
  if (!canChange(s.status)) redirect(`/portal/orders/${s.id}`);
  const data = await loadOrderFormData(client, await getLocale());
  const ownNotes = s.source !== "MANUAL";
  return (
    <>
      <Link href={`/portal/orders/${s.id}`} className="mb-3 inline-flex h-8 items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors duration-150 hover:text-slate-900"><ArrowLeft className="h-4 w-4" aria-hidden />{s.trackingNo}</Link>
      <PageHeader title={t("editTitle", { tracking: s.trackingNo })} />
      <OrderForm
        {...data}
        phone={process.env.COMPANY_PHONE || undefined}
        initial={{
          id: s.id,
          version: s.updatedAt.getTime(),
          zoneId: s.zoneId,
          manualFee: s.feeOverridden ? s.deliveryFee : null,
          ownNotes,
          fields: {
            recipientName: s.recipientName,
            recipientPhone: s.recipientPhone,
            backupPhone: s.backupPhone ?? "",
            recipientAddress: s.recipientAddress,
            recipientLocality: s.recipientLocality ?? "",
            senderAddress: s.senderAddress ?? "",
            type: s.type,
            weightKg: s.weightGrams ? String(s.weightGrams / 1000) : "",
            pieces: String(s.pieces),
            contents: s.contents ?? "",
            codAmount: s.codAmount ? String(s.codAmount / 100) : "",
            desiredDate: dateInput(s.desiredDate),
            notes: ownNotes ? s.notes ?? "" : "",
          },
        }}
      />
    </>
  );
}
