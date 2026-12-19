"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CircleAlert } from "lucide-react";
import { Button, EmptyState, LinkButton } from "@/components/ui";

/** A page of the portal that failed to load, with the menu still around it. */
export default function PortalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("portal");
  const router = useRouter();
  return (
    <EmptyState
      icon={CircleAlert}
      title={t("errorTitle")}
      hint={t("errorHint")}
      className="py-20"
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => startTransition(() => { router.refresh(); reset(); })}>{t("retry")}</Button>
          <LinkButton variant="secondary" href="/portal">{t("backToOrders")}</LinkButton>
        </div>
      }
    />
  );
}
