import type { Prisma } from "@prisma/client";
import { CASH_METHODS } from "./courier";
import { db } from "./db";
import type { Checking } from "./unsent";

/** Steps drivers made without signal that wait for the office to decide (LateStep). */

const include = {
  user: { select: { name: true } },
  shipment: { select: { trackingNo: true, recipientName: true, recipientAddress: true, recipientLocality: true, client: { select: { name: true } } } },
} satisfies Prisma.LateStepInclude;
export type WaitingStep = Prisma.LateStepGetPayload<{ include: typeof include }>;

/** What one driver did at one parcel: the last step says how it ended. */
export type Waiting = { last: WaitingStep; steps: WaitingStep[]; /** Cash taken there, bani. */ cash: number };

/** Oldest first, one entry per parcel and driver. */
export async function loadWaiting(where: { userId?: string; shipmentId?: string } = {}): Promise<Waiting[]> {
  const steps = await db.lateStep.findMany({ where: { ...where, decision: null }, orderBy: { madeAt: "asc" }, include });
  const groups = new Map<string, WaitingStep[]>();
  for (const s of steps) groups.set(`${s.shipmentId} ${s.userId}`, [...(groups.get(`${s.shipmentId} ${s.userId}`) ?? []), s]);
  return [...groups.values()].map((g) => ({
    last: g.at(-1)!,
    steps: g,
    cash: g.reduce((a, s) => a + (s.codMethod && (CASH_METHODS as readonly string[]).includes(s.codMethod) ? s.codAmount ?? 0 : 0), 0),
  }));
}

/** The same, as the driver's app shows them. */
export async function loadChecking(userId: string): Promise<Checking[]> {
  return (await loadWaiting({ userId })).map(({ last, cash }) => ({ id: last.shipmentId, address: last.shipment.recipientAddress, to: last.toStatus, madeAt: last.madeAt.getTime(), cash }));
}
