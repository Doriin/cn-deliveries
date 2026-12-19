"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import { ProblemView } from "./ProblemView";
import { Button, LinkButton } from "./ui";

/** A page that failed to load. Trying again asks the server for the page anew. */
export function ErrorView({ reset, alone }: { reset: () => void; alone?: boolean }) {
  const t = useTranslations("common");
  const router = useRouter();
  return (
    <ProblemView alone={alone} icon={AlertTriangle} title={t("errorTitle")} text={t("errorText")}>
      <Button onClick={() => startTransition(() => { router.refresh(); reset(); })}><RotateCcw className="h-4 w-4" aria-hidden />{t("retry")}</Button>
      <LinkButton variant="secondary" href="/"><ArrowLeft className="h-4 w-4" aria-hidden />{t("home")}</LinkButton>
    </ProblemView>
  );
}
