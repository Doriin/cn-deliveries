import { db } from "@/lib/db";
import { authenticate } from "@/lib/shopConnections";
import { cleanUrl, PLATFORMS, shopKey } from "@/lib/shopApi";
import { apiError, isApiError, jsonBody } from "../respond";

/** The plugin tells us where the shop is and where to send status changes, and gets the secret that signs them. */
export async function POST(req: Request) {
  const caller = await authenticate(req);
  if (isApiError(caller)) return apiError(caller);
  const body = await jsonBody(req);
  if (typeof body !== "object" || body === null) return apiError({ code: "invalidJson" });
  const b = body as Record<string, unknown>;
  const platform = typeof b.platform === "string" ? PLATFORMS[b.platform.toLowerCase()] : undefined;
  if (b.webhookUrl && !cleanUrl(b.webhookUrl)) return apiError({ code: "invalidUrl", field: "webhookUrl" });
  // A key belongs to one shop: a copy of the shop (staging, a second site) needs its own key.
  const shopUrl = cleanUrl(b.shopUrl);
  if (shopUrl && caller.shopUrl && shopKey(shopUrl) !== shopKey(caller.shopUrl)) return apiError({ code: "keyInUse", field: "shopUrl" });
  const conn = await db.shopConnection.update({
    where: { id: caller.id },
    data: {
      platform: platform && platform !== "SHOPIFY" ? platform : caller.platform,
      shopUrl: shopUrl ?? caller.shopUrl,
      webhookUrl: b.webhookUrl === null ? null : (cleanUrl(b.webhookUrl) ?? caller.webhookUrl),
      pluginVersion: typeof b.version === "string" ? b.version.slice(0, 40) : caller.pluginVersion,
    },
  });
  return Response.json({ client: { name: caller.client.name }, webhookSecret: conn.webhookSecret });
}
