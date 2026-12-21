"use client";

import { useTranslations } from "next-intl";
import type { ShipmentStatus } from "@prisma/client";

const clock = new Intl.DateTimeFormat("ro-MD", { timeZone: "Europe/Chisinau", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "Livrat la 14:05": a step in the driver's words, with the time they made it. */
export function useStepText() {
  const t = useTranslations("courier.did");
  return (s: { to: ShipmentStatus; madeAt: number }) => t(s.to, { time: clock.format(s.madeAt) });
}
