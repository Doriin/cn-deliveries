"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui";

/** Copies a value (an IBAN, a key) and says so on the button for a moment. */
export function CopyButton({ value, className }: { value: string; className?: string }) {
  const t = useTranslations("common");
  const [done, setDone] = useState(false);
  const copy = async () => {
    let ok = await navigator.clipboard?.writeText(value).then(() => true, () => false);
    if (!ok) {
      // Older browsers and locked-down pages: copy through a hidden text field.
      const field = Object.assign(document.createElement("textarea"), { value, readOnly: true });
      field.style.cssText = "position:fixed;opacity:0";
      document.body.append(field);
      field.select();
      ok = document.execCommand("copy");
      field.remove();
    }
    if (!ok) return;
    setDone(true);
    setTimeout(() => setDone(false), 1600);
  };
  return (
    <Button type="button" variant="ghost" size="sm" onClick={copy} className={className} aria-live="polite">
      {done ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      {done ? t("copied") : t("copy")}
    </Button>
  );
}
