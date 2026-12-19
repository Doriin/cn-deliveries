"use server";

import { revalidatePath } from "next/cache";
import type { ShipmentStatus } from "@prisma/client";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { planCouriers } from "@/lib/shipments";
import { STATUSES } from "@/lib/status";

export type PlanMove = { id: string; from: string | null; to: string | null; status: ShipmentStatus };
export type PlanSaved = { ok?: boolean; error?: string; moved?: number; skipped?: string[] };

const idOrNull = (v: unknown) => (v === null ? null : typeof v === "string" && v ? v : undefined);

/** Saves the planning board: the parcels whose courier was changed there. */
export async function savePlan(moves: PlanMove[]): Promise<PlanSaved> {
  const user = await requireUser(OFFICE_ROLES);
  if (!Array.isArray(moves) || moves.length > 2000) return { error: "notSent" };
  const clean: PlanMove[] = [];
  for (const m of moves) {
    const [from, to] = [idOrNull(m?.from), idOrNull(m?.to)];
    if (typeof m?.id !== "string" || from === undefined || to === undefined || !STATUSES.includes(m.status)) return { error: "notSent" };
    clean.push({ id: m.id, from, to, status: m.status });
  }
  if (!clean.length) return { ok: true, moved: 0, skipped: [] };
  const r = await planCouriers(clean, user.id);
  if (r.error) return { error: r.error };
  revalidatePath("/planning");
  revalidatePath("/manifest");
  revalidatePath("/");
  return { ok: true, moved: r.moved, skipped: r.skipped };
}
