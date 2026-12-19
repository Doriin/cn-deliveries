import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { BackLink, PageHeader } from "@/components/ui";
import { ClientForm } from "../ClientForm";

export default async function NewClientPage() {
  await requireUser(OFFICE_ROLES);
  const t = await getTranslations("clients");
  const zones = await db.zone.findMany({ orderBy: { sortOrder: "asc" } });
  return (
    <div className="max-w-4xl">
      <BackLink href="/clients">{t("back")}</BackLink>
      <PageHeader title={t("new")} />
      <ClientForm zones={zones} />
    </div>
  );
}
