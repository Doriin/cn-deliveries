import { currentUser, OFFICE_ROLES } from "@/lib/auth";
import { db } from "@/lib/db";
import { looksLikePhone } from "@/lib/portal";
import { normalizePhone } from "@/lib/text";

export type KnownRecipient = {
  name: string; locality: string | null; address: string; backupPhone: string | null;
  delivered: number; refused: number;
  /** An order still open to the same number: probably this one, entered already. */
  open: { id: string; trackingNo: string; client: string | null } | null;
};

/** The recipient with this phone number, from their latest order: fills in the new order form. A client sees only their own orders. */
export async function GET(req: Request) {
  const user = await currentUser();
  const office = !!user && OFFICE_ROLES.includes(user.role);
  if (!user || !(office || (user.role === "CLIENT" && user.clientId))) return new Response("Forbidden", { status: 403 });
  const phone = normalizePhone(new URL(req.url).searchParams.get("phone") ?? "");
  if (!looksLikePhone(phone)) return Response.json(null);
  const mine = { recipientPhone: phone, personalDataRemovedAt: null, ...(!office && { clientId: user.clientId! }) };
  const [last, delivered, refused, open] = await Promise.all([
    db.shipment.findFirst({ where: mine, orderBy: { createdAt: "desc" }, select: { recipientName: true, recipientLocality: true, recipientAddress: true, backupPhone: true } }),
    db.shipment.count({ where: { ...mine, status: "DELIVERED" } }),
    db.shipment.count({ where: { ...mine, status: { in: ["REFUSED", "RETURNING", "RETURNED"] } } }),
    db.shipment.findFirst({
      where: { ...mine, status: { in: ["NEW", "CONFIRMED", "PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "POSTPONED", "FAILED_ATTEMPT", "ON_HOLD"] } },
      orderBy: { createdAt: "desc" }, select: { id: true, trackingNo: true, client: { select: { name: true } } },
    }),
  ]);
  if (!last) return Response.json(null);
  return Response.json({
    name: last.recipientName, locality: last.recipientLocality, address: last.recipientAddress, backupPhone: last.backupPhone, delivered, refused,
    open: open && { id: open.id, trackingNo: open.trackingNo, client: office ? open.client.name : null },
  } satisfies KnownRecipient);
}
