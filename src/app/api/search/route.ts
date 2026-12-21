import type { ShipmentStatus } from "@prisma/client";
import { currentUser, OFFICE_ROLES } from "@/lib/auth";
import { db } from "@/lib/db";
import { FINAL_STATUSES } from "@/lib/status";
import { shipmentWhere } from "@/lib/shipmentFilters";

export type FoundOrder = { id: string; trackingNo: string; status: ShipmentStatus; who: string; phone: string; place: string; client: string };
export type Found = { orders: FoundOrder[]; clients: { id: string; name: string }[]; total: number };

const ROWS = 7;

/** What the search box in the menu shows while typing: orders still open first, then the closed ones, newest first. */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user || !OFFICE_ROLES.includes(user.role)) return new Response("Forbidden", { status: 403 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return Response.json({ orders: [], clients: [], total: 0 } satisfies Found);
  const where = await shipmentWhere({ q, status: "ALL" });
  const pick = {
    orderBy: { createdAt: "desc" as const },
    select: { id: true, trackingNo: true, status: true, recipientName: true, recipientPhone: true, recipientLocality: true, recipientAddress: true, client: { select: { name: true } } },
  };
  const [open, total, clients] = await Promise.all([
    db.shipment.findMany({ where: { AND: [where, { status: { notIn: FINAL_STATUSES } }] }, take: ROWS, ...pick }),
    db.shipment.count({ where }),
    db.client.findMany({ where: { name: { contains: q, mode: "insensitive" } }, orderBy: { name: "asc" }, take: 3, select: { id: true, name: true } }),
  ]);
  const closed = open.length < ROWS ? await db.shipment.findMany({ where: { AND: [where, { status: { in: FINAL_STATUSES } }] }, take: ROWS - open.length, ...pick }) : [];
  const orders = [...open, ...closed].map((s) => ({
    id: s.id, trackingNo: s.trackingNo, status: s.status, who: s.recipientName, phone: s.recipientPhone,
    place: [s.recipientLocality, s.recipientAddress].filter(Boolean).join(", "), client: s.client.name,
  }));
  return Response.json({ orders, clients, total } satisfies Found);
}
