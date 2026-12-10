import { headers } from "next/headers";
import { db } from "@/lib/db";
import { baseUrl, sameSecret } from "@/lib/shopApi";
import { exchangeCode, isShopDomain, subscribeWebhooks, unseal, validQueryHmac } from "@/lib/shopify";
import { shopifyPage } from "@/lib/shopifyPage";

/** Shopify sends the merchant back with a code: it becomes the store's token, and we subscribe to its orders. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const shop = params.get("shop");
  const code = params.get("code");
  const state = params.get("state");
  const conn = isShopDomain(shop) ? await db.shopConnection.findUnique({ where: { shopifyDomain: shop } }) : null;
  const secret = unseal(conn?.shopifyClientSecret ?? null);
  if (!conn || !secret || !code || !state || !conn.shopifyState || !sameSecret(state, conn.shopifyState) || !validQueryHmac(params, secret)) {
    return shopifyPage("Instalarea nu a putut fi verificată. Încercați din nou din linkul primit.", "Не удалось проверить установку. Попробуйте ещё раз по полученной ссылке.", 401);
  }
  try {
    const installed = await exchangeCode(conn, code);
    await subscribeWebhooks(installed, `${baseUrl(await headers())}/api/shopify/webhooks`);
  } catch (e) {
    await db.shopConnection.update({ where: { id: conn.id }, data: { lastPushError: `install: ${e instanceof Error ? e.message : "error"}`.slice(0, 300) } });
    return shopifyPage("Shopify nu a terminat instalarea. Încercați din nou peste câteva minute.", "Shopify не завершил установку. Попробуйте ещё раз через несколько минут.", 502);
  }
  return shopifyPage("Gata: magazinul e conectat la CN Deliveries. Comenzile cu livrare CN Deliveries ajung singure la noi.", "Готово: магазин подключён к CN Deliveries. Заказы с доставкой CN Deliveries приходят к нам автоматически.");
}
