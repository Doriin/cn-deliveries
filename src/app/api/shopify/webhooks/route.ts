import { db } from "@/lib/db";
import { todayMD } from "@/lib/dates";
import { errorMessage } from "@/lib/shopApi";
import { FINAL_STATUSES } from "@/lib/status";
import { cancelFromShop, createFromShop, findByRef, updateFromShop } from "@/lib/shopConnections";
import { fromShopifyOrder, isShopDomain, missedOrder, unseal, usesCnDelivery, validWebhookHmac, type ShopifyOrderPayload } from "@/lib/shopify";

/** Shopify tells us about new, changed and cancelled orders and about the app being removed. Answered within Shopify's 5 seconds. */
export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer());
  const shop = req.headers.get("x-shopify-shop-domain");
  const topic = req.headers.get("x-shopify-topic");
  const conn = isShopDomain(shop)
    ? await db.shopConnection.findUnique({ where: { shopifyDomain: shop }, include: { client: { select: { id: true, name: true, address: true, active: true } } } })
    : null;
  const secret = unseal(conn?.shopifyClientSecret ?? null);
  if (!conn || !secret || !validWebhookHmac(raw, req.headers.get("x-shopify-hmac-sha256"), secret)) return new Response("Unauthorized", { status: 401 });

  if (topic === "app/uninstalled") {
    await db.shopConnection.update({ where: { id: conn.id }, data: { revokedAt: new Date(), shopifyToken: null, shopifyRefreshToken: null } });
    return new Response("ok");
  }
  if (conn.revokedAt || !conn.client.active) return new Response("ok");

  let order: ShopifyOrderPayload;
  try {
    order = JSON.parse(raw.toString("utf8"));
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  if (topic === "orders/create" || topic === "orders/updated") {
    const existing = await findByRef(conn, String(order.id));
    // Shopify sends every change of an order, most of which are not about the delivery.
    if (existing ? FINAL_STATUSES.includes(existing.status) : topic === "orders/create" ? !usesCnDelivery(order) : !missedOrder(order, conn.createdAt)) return new Response("ok");
    const parsed = fromShopifyOrder(order, todayMD());
    const result = "code" in parsed ? parsed : existing ? await updateFromShop(conn, existing.trackingNo, parsed) : await createFromShop(conn, parsed);
    if ("code" in result) {
      const what = result.field ? `${errorMessage(result.code)} (${result.field})` : errorMessage(result.code);
      await db.shopConnection.update({ where: { id: conn.id }, data: { lastPushError: `${order.name ?? order.id}: ${what}`.slice(0, 300) } });
    }
    return new Response("ok");
  }

  if (topic === "orders/cancelled") {
    const s = await findByRef(conn, String(order.id));
    if (s) await cancelFromShop(conn, s.trackingNo);
    return new Response("ok");
  }

  return new Response("ok");
}
