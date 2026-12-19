import { getTranslations } from "next-intl/server";
import { ArrowLeft, FileQuestion } from "lucide-react";
import { ProblemView } from "@/components/ProblemView";
import { LinkButton } from "@/components/ui";

export default async function NotFound() {
  const t = await getTranslations("common");
  return (
    <ProblemView alone icon={FileQuestion} title={t("notFoundTitle")} text={t("notFoundText")}>
      <LinkButton variant="secondary" href="/"><ArrowLeft className="h-4 w-4" aria-hidden />{t("home")}</LinkButton>
    </ProblemView>
  );
}
