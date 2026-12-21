import type { ShipmentStatus } from "@prisma/client";
import type { KeptFile } from "./parcelDraft";

/**
 * Steps a driver made on their parcels that wait on the phone until the server has them (kept and sent by
 * `src/components/courier/outbox.ts`, taken in by `courierStep.ts`), and what the screens show meanwhile.
 */

/** What can be done without signal: closing a visit to a parcel already in the driver's hands. */
export const WITHOUT_SIGNAL: ShipmentStatus[] = ["DELIVERED", "FAILED_ATTEMPT", "REFUSED", "POSTPONED", "ON_HOLD"];

/** The server's answer. `held`: the parcel had changed, so the office decides. `at`: the server's clock. */
export type StepAnswer = { ok: true; held: boolean; at: number; error?: undefined } | { ok?: undefined; error: string };

export type UnsentStep = {
  /** The one-time key it is sent with, every time. */
  key: string;
  user: string;
  parcel: string;
  to: ShipmentStatus;
  /** The parcel's status on the driver's screen. */
  seen: ShipmentStatus;
  /** The address, to name the parcel by. */
  label: string;
  /** The phone's clock. */
  madeAt: number;
  /** The form as it is sent, without the photo. */
  fields: Record<string, string>;
  /** Cash taken with it, bani. */
  cash: number;
  photo: KeptFile | null;
  /** A send was started: it may have reached the server even if no answer came. */
  tried: boolean;
  /** `held`: the office decides. An answered step stays a while, for screens made before it. */
  state: "unsent" | "sent" | "held";
  /** The server's clock. */
  answeredAt: number | null;
};

const inOrder = (a: UnsentStep, b: UnsentStep) => a.madeAt - b.madeAt;

/** What a screen made by the server at `rendered` cannot know, in the order it was done. */
export function stepsSince(steps: readonly UnsentStep[], rendered: number): UnsentStep[] {
  return steps.filter((s) => s.state === "unsent" || (s.answeredAt ?? 0) > rendered).sort(inOrder);
}

export function lastStep(steps: readonly UnsentStep[], parcel: string, rendered: number): UnsentStep | null {
  return stepsSince(steps, rendered).findLast((s) => s.parcel === parcel) ?? null;
}

/** The next step to send for this driver. `skip`: parcels the server could not take now; their later steps wait too. */
export function nextToSend(steps: readonly UnsentStep[], user: string, skip: ReadonlySet<string>): UnsentStep | null {
  return steps.filter((s) => s.state === "unsent" && s.user === user && !skip.has(s.parcel)).sort(inOrder)[0] ?? null;
}

/** A step can be taken back while it surely never left the phone and nothing was done after it. */
export function canCancel(steps: readonly UnsentStep[], step: UnsentStep): boolean {
  return step.state === "unsent" && !step.tried && !steps.some((s) => s.parcel === step.parcel && s.madeAt > step.madeAt);
}

const KEEP_ANSWERED_MS = 864e5;

/** Keys of answered steps no screen needs any more. Unsent ones are never given up. */
export function expired(steps: readonly UnsentStep[], now: number): string[] {
  return steps.filter((s) => s.state !== "unsent" && now - s.madeAt > KEEP_ANSWERED_MS).map((s) => s.key);
}

type Row = { id: string; address: string; cod: number };
type Done = { id: string; address: string };
/** A step the office has to look at. `madeAt`: ms; `cash`: taken with it, bani. */
export type Checking = { id: string; address: string; to: ShipmentStatus; madeAt: number; cash: number };

/** The driver's list as the server made it at `rendered`, with what they have done since. */
export function dayNow<R extends Row, D extends Done>(
  day: { deliver: { locality: string | null; stops: R[] }[]; retry: R[]; delivered: D[]; checking: Checking[] },
  steps: readonly UnsentStep[],
  rendered: number,
) {
  const last = new Map(stepsSince(steps, rendered).map((s) => [s.parcel, s]));
  const waiting = new Set(day.checking.map((c) => c.id));
  const again = (r: R) => last.get(r.id)?.to === "FAILED_ATTEMPT" && last.get(r.id)!.state !== "held" && !waiting.has(r.id);
  const untouched = (r: R) => !last.has(r.id) && !waiting.has(r.id);
  const retry = [
    ...day.deliver.flatMap((g) => g.stops).filter(again),
    ...day.retry.filter((r) => untouched(r) || again(r)),
  ].map((r) => ({ ...r, step: last.get(r.id) ?? null }));
  const deliver = day.deliver.map((g) => ({ ...g, stops: g.stops.filter(untouched) })).filter((g) => g.stops.length);
  const listed = new Set(retry.map((r) => r.id));
  const since = [...last.values()];
  const unsent = since.filter((s) => s.state === "unsent" && !listed.has(s.parcel));
  const known = new Set([...day.delivered, ...day.checking].map((d) => d.id));
  const arrived = since.filter((s) => s.state === "sent" && s.to === "DELIVERED" && !known.has(s.parcel)).map((s) => ({ id: s.parcel, address: s.label }));
  const checking = [...since.filter((s) => s.state === "held" && !known.has(s.parcel)).map((s): Checking => ({ id: s.parcel, address: s.label, to: s.to, madeAt: s.madeAt, cash: s.cash })), ...day.checking];
  const open = [...deliver.flatMap((g) => g.stops), ...retry];
  return {
    deliver,
    retry,
    unsent,
    delivered: [...arrived.reverse(), ...day.delivered] as (Done & Partial<D>)[],
    checking,
    left: open.length,
    done: day.delivered.length + arrived.length + unsent.filter((s) => s.to === "DELIVERED").length,
    cod: open.reduce((a, r) => a + r.cod, 0),
  };
}

/** The cash in the driver's pocket, bani: what the server counts, plus what it does not know yet or has not recorded. */
export function cashNow(known: { cashHeld: number; checking: Checking[] }, steps: readonly UnsentStep[], rendered: number): { total: number; unsent: number; checking: number } {
  const since = stepsSince(steps, rendered);
  const sum = (state: UnsentStep["state"]) => since.filter((s) => s.state === state).reduce((a, s) => a + s.cash, 0);
  const checking = known.checking.reduce((a, c) => a + c.cash, 0) + sum("held");
  return { total: known.cashHeld + checking + sum("unsent") + sum("sent"), unsent: sum("unsent"), checking };
}
