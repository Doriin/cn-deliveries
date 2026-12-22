import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { dateInput } from "@/lib/form";
import { checkCodChange } from "@/lib/corrections";
import { loadShipmentFormData } from "@/lib/shipmentFormData";
import { ShipmentForm } from "../../ShipmentForm";

export default async function EditShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser(OFFICE_ROLES);
  const { id } = await params;
  const t = await getTranslations("shipments");
  const s = await db.shipment.findUnique({ where: { id }, include: { codPayments: true } });
  if (!s) notFound();
  if (s.personalDataRemovedAt) redirect(`/shipments/${s.id}`);
  const data = await loadShipmentFormData(await getLocale(), s.courierId);
  const initial: Record<string, string> = {
    id: s.id,
    version: String(s.updatedAt.getTime()),
    clientId: s.clientId,
    feeMode: s.feeMode,
    senderName: s.senderName ?? "",
    senderPhone: s.senderPhone ?? "",
    senderAddress: s.senderAddress ?? "",
    recipientName: s.recipientName,
    recipientPhone: s.recipientPhone,
    backupPhone: s.backupPhone ?? "",
    recipientAddress: s.recipientAddress,
    recipientLocality: s.recipientLocality ?? "",
    zoneId: s.zoneId ?? "",
    type: s.type,
    weightKg: s.weightGrams ? String(s.weightGrams / 1000) : "",
    pieces: String(s.pieces),
    contents: s.contents ?? "",
    codAmount: s.codAmount ? String(s.codAmount / 100) : "",
    feeOverride: s.feeOverridden ? String(s.deliveryFee / 100) : "",
    desiredDate: dateInput(s.desiredDate),
    courierId: s.courierId ?? "",
    notes: s.notes ?? "",
  };
  // Whether the COD of a delivered order can still change, whatever the new amount is.
  const { error: codLock } = checkCodChange({ status: s.status, before: s.codAmount, after: s.codAmount + 1, payments: s.codPayments });
  const delivered = s.status === "DELIVERED" ? { codLock, payment: s.codPayments[0] ? { amount: s.codPayments[0].amount } : null } : undefined;
  return (
    <>
      <PageHeader title={`${t("edit")} ${s.trackingNo}`} />
      <ShipmentForm {...data} initial={initial} delivered={delivered} />
    </>
  );
}
