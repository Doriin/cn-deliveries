"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { assignCourierAction } from "@/app/actions/shipments";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Field, Select } from "@/components/ui";
import { DeliveryDateField } from "../DeliveryDateField";

export function DeliveryAssignmentForm({ id, courierId, desiredDate, couriers }: {
  id: string;
  courierId: string | null;
  desiredDate: string;
  couriers: { id: string; name: string }[];
}) {
  const t = useTranslations("shipments");
  const router = useRouter();

  return (
    <ActionForm action={assignCourierAction} onSuccess={() => router.refresh()} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="seenDate" value={desiredDate} />
      <input type="hidden" name="seenCourier" value={courierId ?? ""} />
      <DeliveryDateField key={desiredDate} defaultValue={desiredDate} />
      <Field label={t("courier")}>
        <Select key={courierId} name="courierId" defaultValue={courierId ?? ""}>
          <option value="">{t("noCourier")}</option>
          {couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      <SubmitButton variant="secondary" className="justify-self-start">{t("assign")}</SubmitButton>
    </ActionForm>
  );
}
