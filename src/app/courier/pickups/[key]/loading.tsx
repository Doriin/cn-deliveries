import { getTranslations } from "next-intl/server";
import { SubSkeleton } from "../../Skeleton";

export default async function ClientStopLoading() {
  const t = await getTranslations("courier");
  return <SubSkeleton title={t("visitPickUp")} backLabel={t("back")} kind="stop" />;
}
