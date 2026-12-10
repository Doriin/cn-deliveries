import { db } from "@/lib/db";
import { isShopDomain, unseal, validWebhookHmac } from "@/lib/shopify";

/**
 * Shopify's privacy requests (customers/data_request, customers/redact, shop/redact). The orders a shop sent are delivery
 * records CN Deliveries must keep, so they are acknowledged and nothing else is stored about the shop's customers.
 */
export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer());
  const shop = req.headers.get("x-shopify-shop-domain");
  const conn = isShopDomain(shop) ? await db.shopConnection.findUnique({ where: { shopifyDomain: shop } }) : null;
  const secret = unseal(conn?.shopifyClientSecret ?? null);
  if (!secret || !validWebhookHmac(raw, req.headers.get("x-shopify-hmac-sha256"), secret)) return new Response("Unauthorized", { status: 401 });
  return new Response("ok");
}
