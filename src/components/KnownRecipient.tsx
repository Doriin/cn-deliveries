"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, CornerDownLeft, UserCheck } from "lucide-react";
import type { KnownRecipient as Known } from "@/app/api/recipient/route";
import { looksLikePhone } from "@/lib/portal";
import { normalizePhone } from "@/lib/text";
import { btnClass } from "./ui";
import { typeInto } from "./usePopover";

/**
 * Under the phone of a new order: who it belongs to from earlier orders, with one button that fills in the rest, and an
 * order still open to the same person, so that the same parcel is not entered twice. `base`: where orders open.
 */
export function KnownRecipient({ phone, base, onFill }: { phone: string; base: string; onFill: (r: Known) => void }) {
  const t = useTranslations("known");
  const [known, setKnown] = useState<{ phone: string; data: Known } | null>(null);
  const [filled, setFilled] = useState("");
  const number = normalizePhone(phone);
  const whole = looksLikePhone(number);

  useEffect(() => {
    if (!whole) return setKnown(null);
    const stop = new AbortController();
    const wait = window.setTimeout(async () => {
      try {
        const r = await fetch(`/api/recipient?phone=${encodeURIComponent(number)}`, { signal: stop.signal });
        const data = r.ok && r.headers.get("content-type")?.includes("json") ? ((await r.json()) as Known | null) : null;
        setKnown(data && { phone: number, data });
      } catch {
        // Typed on, or offline: the order is filled in by hand.
      }
    }, 200);
    return () => { stop.abort(); window.clearTimeout(wait); };
  }, [number, whole]);

  const k = known?.phone === number ? known.data : null;
  if (!k) return null;
  return (
    <div className="kr col-span-full" role="status">
      <UserCheck aria-hidden />
      <div>
        <b>{k.name}</b>
        <span>{[k.locality, k.address].filter(Boolean).join(", ")}</span>
        <small>{t("delivered", { count: k.delivered })}{k.refused > 0 && <em>{t("refused", { count: k.refused })}</em>}</small>
      </div>
      {filled !== number && <button type="button" className={btnClass("secondary", "sm")} onClick={() => { onFill(k); setFilled(number); }}><CornerDownLeft aria-hidden />{t("fill")}</button>}
      {k.open && (
        <p>
          <AlertTriangle aria-hidden />
          <span>{t(k.open.client ? "openFor" : "open", { client: k.open.client ?? "" })} <Link href={`${base}/${k.open.id}`} target="_blank">{k.open.trackingNo}</Link></span>
        </p>
      )}
    </div>
  );
}

/** Writes the known values into the form's own fields, as typing would. */
export function fillFields(form: HTMLFormElement | null | undefined, values: Record<string, string | null>) {
  for (const [name, value] of Object.entries(values)) {
    const field = form?.elements.namedItem(name);
    if (value && field instanceof HTMLInputElement) typeInto(field, value);
  }
}
