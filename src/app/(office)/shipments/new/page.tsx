import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Printer } from "lucide-react";
import { db } from "@/lib/db";
import { Alert, PageHeader } from "@/components/ui";
import { loadShipmentFormData } from "@/lib/shipmentFormData";
import { ShipmentForm } from "../ShipmentForm";

export default async function NewShipmentPage({ searchParams }: { searchParams: Promise<{ client?: string; created?: string }> }) {
  await requireUser(OFFICE_ROLES);
  const sp = await searchParams;
  const t = await getTranslations("shipments");
  const data = await loadShipmentFormData(await getLocale());
  // After "Save and add another": the order just saved, to open or label.
  const created = sp.created ? await db.shipment.findUnique({ where: { trackingNo: sp.created }, select: { id: true, trackingNo: true } }) : null;
  return (
    <>
      <PageHeader title={t("new")} />
      {created && (
        <div className="mb-5">
          <Alert kind="success">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>{t("created", { tracking: created.trackingNo })}</span>
              <Link href={`/shipments/${created.id}`} className="font-semibold underline underline-offset-2">{t("open")}</Link>
              <Link href={`/labels?ids=${created.id}`} target="_blank" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
                <Printer className="h-3.5 w-3.5" aria-hidden />{t("printLabel")}
              </Link>
            </span>
          </Alert>
        </div>
      )}
      <ShipmentForm key={sp.created ?? "form"} {...data} initial={{ clientId: sp.client ?? "", ...(created ? { created: created.trackingNo } : {}) }} />
    </>
  );
}
