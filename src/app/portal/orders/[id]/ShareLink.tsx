"use client";

import { useTranslations } from "next-intl";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";

/** Sends the recipient's tracking page with the phone's own share menu, or copies its link where there is none. */
export function ShareLink({ path, title, className }: { path: string; title: string; className?: string }) {
  const t = useTranslations("portal");
  const share = async () => {
    const url = new URL(path, window.location.origin).href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("linkCopied"), { position: "bottom-right" });
    } catch {
      window.prompt(title, url);
    }
  };
  return (
    <Button type="button" variant="ghost" onClick={share} className={className}>
      <Share2 className="h-4 w-4" aria-hidden />{t("shareLink")}
    </Button>
  );
}
