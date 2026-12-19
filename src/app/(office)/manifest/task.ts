import type { ShipmentStatus } from "@prisma/client";
import { batchTarget } from "@/lib/courier";

export type StopTask = "taskPickup" | "taskDeliver" | "taskReturn" | "taskDepot";

/**
 * What the courier does at the stop: collect from the client, deliver, give a return back to the client, or bring a refused
 * parcel to the warehouse. Pickups and returns are met at the sender, as in the courier's app.
 */
export function stopTask(status: ShipmentStatus): StopTask {
  if (batchTarget("visit", status)) return status === "RETURNING" ? "taskReturn" : "taskPickup";
  if (status === "REFUSED") return "taskDepot";
  return "taskDeliver";
}

/** The stop is at the sender's (a pickup or a return), not at the recipient's. */
export const atSender = (task: StopTask) => task === "taskPickup" || task === "taskReturn";
