import { getTranslations } from "next-intl/server";
import { PackageX } from "lucide-react";
import { EmptyState, LinkButton } from "@/components/ui";

/** An order that does not exist or belongs to another client. */
export default async function PortalNotFound() {
  const t = await getTranslations("portal");
  return <EmptyState icon={PackageX} title={t("notFoundTitle")} hint={t("notFoundHint")} action={<LinkButton href="/portal">{t("backToOrders")}</LinkButton>} className="py-20" />;
}
