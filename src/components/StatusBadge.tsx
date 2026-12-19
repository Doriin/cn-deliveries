import type { ShipmentStatus } from "@prisma/client";
import { useTranslations } from "next-intl";
import { STATUS_TONE, type StatusTone } from "@/lib/status";

/** A status as plain text with a small mark. Colour is kept for the states that need attention. */
export function StatusBadge({ status, size = "sm" }: { status: ShipmentStatus; size?: "sm" | "md" }) {
  const t = useTranslations("status");
  return (
    <span className="ui-status" data-tone={STATUS_TONE[status]} data-size={size}>
      <i aria-hidden />
      {t(status)}
    </span>
  );
}

/** The badge's colour as a solid fill, for dots and the current stop of a route: one colour per status everywhere. */
const TONE_FILL: Record<StatusTone, string> = {
  wait: "bg-[var(--d-road)]",
  road: "bg-[var(--d-road)]",
  hold: "bg-[var(--d-ink-4)]",
  bad: "bg-[var(--d-stop)]",
  back: "bg-[var(--d-ink-3)]",
  done: "bg-[var(--d-ok)]",
  off: "bg-[var(--d-ink-4)]",
};
export const statusFill = (status: ShipmentStatus) => TONE_FILL[STATUS_TONE[status]];
