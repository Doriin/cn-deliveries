import { Prisma, type ShopConnection, type ShopPlatform } from "@prisma/client";
import { db } from "./db";
import { CLIENT_CAN_CHANGE, orderInput } from "./portal";
import { changeStatus, createShipment } from "./shipments";
import { apiShipment, bearerKey, hashKey, newApiKey, newWebhookSecret, type ApiError, type ApiShipmentRow, type ShopOrder } from "./shopApi";

/** Online shops linked to a client: keys, the orders they send, and what goes back to them. */

export const SHIPMENT_ROW = {
  id: true,
  trackingNo: true,
  trackKey: true,
  externalRef: true,
  status: true,
  statusReason: true,
  codAmount: true,
  deliveryFee: true,
  zoneId: true,
  feeOverridden: true,
  deliveredAt: true,
  updatedAt: true,
  events: { where: { toStatus: "DELIVERED", undoneAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { receivedBy: true } },
} satisfies Prisma.ShipmentSelect;

type Row = Prisma.ShipmentGetPayload<{ select: typeof SHIPMENT_ROW }>;
export const toRow = ({ events, ...s }: Row): ApiShipmentRow => ({ ...s, receivedBy: events[0]?.receivedBy ?? null });
export const shipmentJson = (s: Row, base: string) => apiShipment(toRow(s), base);

export type Caller = ShopConnection & { client: { id: string; name: string; address: string | null } };

const WINDOW_MS = 60_000;
const PER_WINDOW = 120;
const hits = new Map<string, { start: number; count: number }>();

/** Too many requests from one key in the last minute. */
function limited(id: string, now = Date.now()): boolean {
  const h = hits.get(id);
  if (!h || now - h.start > WINDOW_MS) {
    if (hits.size > 5000) hits.clear();
    hits.set(id, { start: now, count: 1 });
    return false;
  }
  h.count += 1;
  return h.count > PER_WINDOW;
}

/** The shop behind a request's API key, or why it is refused. */
export async function authenticate(req: Request): Promise<Caller | ApiError> {
  const key = bearerKey(req.headers.get("authorization"));
  if (!key) return { code: "invalidKey" };
  const conn = await db.shopConnection.findUnique({
    where: { keyHash: hashKey(key) },
    include: { client: { select: { id: true, name: true, address: true, active: true } } },
  });
  if (!conn || conn.revokedAt || !conn.client.active) return { code: "invalidKey" };
  if (limited(conn.id)) return { code: "tooManyRequests" };
  if (!conn.lastUsedAt || Date.now() - conn.lastUsedAt.getTime() > WINDOW_MS) {
    await db.shopConnection.update({ where: { id: conn.id }, data: { lastUsedAt: new Date() } });
  }
  return conn;
}

/** A new key for a client's shop. The key is returned once and only its hash is kept. */
export async function createConnection(clientId: string, platform: ShopPlatform, createdById: string | null) {
  const { key, hash, hint } = newApiKey();
  const conn = await db.shopConnection.create({
    data: { clientId, platform, keyHash: hash, keyHint: hint, webhookSecret: newWebhookSecret(), createdById },
  });
  return { conn, key };
}

export async function revokeConnection(id: string, clientId: string | null) {
  const where = clientId ? { id, clientId, revokedAt: null } : { id, revokedAt: null };
  const { count } = await db.shopConnection.updateMany({ where, data: { revokedAt: new Date(), shopifyToken: null } });
  return count > 0;
}

/** Saves the shop's order once: the same `externalRef` again returns the order already made. */
export async function createFromShop(caller: Caller, o: ShopOrder): Promise<{ shipment: Row; created: boolean } | ApiError> {
  const existing = await findByRef(caller, o.externalRef);
  if (existing) return { shipment: existing, created: false };
  if (!o.order.senderAddress && !caller.client.address) return { code: "requiredFields", field: "pickupAddress" };
  try {
    const s = await createShipment(orderInput(caller.clientId, o.order, null), {
      source: "SHOP",
      shop: { connectionId: caller.id, externalRef: o.externalRef, externalNumber: o.externalNumber },
    });
    return { shipment: await db.shipment.findUniqueOrThrow({ where: { id: s.id }, select: SHIPMENT_ROW }), created: true };
  } catch (e) {
    // Sent twice at the same moment: the other request saved it.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const again = await findByRef(caller, o.externalRef);
      if (again) return { shipment: again, created: false };
    }
    throw e;
  }
}

/** The order a shop sent under this id: with this key, or with an earlier key of the same shop. */
export const findByRef = (caller: Caller, externalRef: string) =>
  db.shipment.findFirst({
    where: { clientId: caller.clientId, externalRef, OR: [{ connectionId: caller.id }, ...(caller.shopUrl ? [{ connection: { shopUrl: caller.shopUrl } }] : [])] },
    orderBy: { createdAt: "desc" },
    select: SHIPMENT_ROW,
  });

export const findByTracking = (caller: Caller, trackingNo: string) =>
  db.shipment.findFirst({ where: { clientId: caller.clientId, trackingNo: trackingNo.toUpperCase() }, select: SHIPMENT_ROW });

/** Cancels a shop's order while the courier has not picked it up. */
export async function cancelFromShop(caller: Caller, trackingNo: string): Promise<Row | ApiError> {
  const s = await findByTracking(caller, trackingNo);
  if (!s) return { code: "notFound" };
  if (s.status !== "CANCELLED") {
    const err = await changeStatus({ shipmentId: s.id, to: "CANCELLED", onlyFrom: CLIENT_CAN_CHANGE });
    if (err) return { code: err };
  }
  return db.shipment.findUniqueOrThrow({ where: { id: s.id }, select: SHIPMENT_ROW });
}

