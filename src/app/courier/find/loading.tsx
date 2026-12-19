import { getTranslations } from "next-intl/server";
import { SubSkeleton } from "../Skeleton";

export default async function FindLoading() {
  const t = await getTranslations("courier");
  return <SubSkeleton title={t("scanTitle")} backLabel={t("back")} kind="list" />;
}
