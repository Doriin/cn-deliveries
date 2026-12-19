import { getTranslations } from "next-intl/server";
import { TabSkeleton } from "../Skeleton";

export default async function DepotLoading() {
  const t = await getTranslations("courier");
  return <TabSkeleton title={t("navDepot")} />;
}
