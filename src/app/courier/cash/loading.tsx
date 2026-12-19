import { getTranslations } from "next-intl/server";
import { TabSkeleton } from "../Skeleton";

export default async function CashLoading() {
  const t = await getTranslations("courier");
  return <TabSkeleton title={t("navCash")} />;
}
