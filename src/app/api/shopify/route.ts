import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { baseUrl } from "@/lib/shopApi";
import { authorizeUrl, isShopDomain, unseal, validQueryHmac } from "@/lib/shopify";
import { shopifyPage } from "@/lib/shopifyPage";

/** The app's address in Shopify: the merchant arrives here to install it, and we send them to Shopify to approve the access. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const shop = params.get("shop");
  if (!isShopDomain(shop)) return shopifyPage("Adresa magazinului lipsește.", "Не указан адрес магазина.", 400);
  const conn = await db.shopConnection.findUnique({ where: { shopifyDomain: shop }, include: { client: { select: { active: true } } } });
  const secret = unseal(conn?.shopifyClientSecret ?? null);
  if (!conn || !conn.shopifyClientId || !secret || !conn.client.active) {
    return shopifyPage("Acest magazin nu e pregătit încă la CN Deliveries. Scrieți-ne și vă ajutăm.", "Этот магазин ещё не подготовлен в CN Deliveries. Напишите нам, и мы поможем.", 404);
  }
  if (params.has("hmac") && !validQueryHmac(params, secret)) return shopifyPage("Semnătura Shopify nu se potrivește.", "Подпись Shopify не совпадает.", 401);
  if (params.has("hmac") && conn.shopifyToken && !conn.revokedAt) {
    return shopifyPage("Magazinul e conectat la CN Deliveries. Comenzile cu livrare CN Deliveries ajung singure la noi.", "Магазин подключён к CN Deliveries. Заказы с доставкой CN Deliveries приходят к нам автоматически.");
  }
  const state = randomBytes(16).toString("hex");
  await db.shopConnection.update({ where: { id: conn.id }, data: { shopifyState: state } });
  return Response.redirect(authorizeUrl(shop, conn.shopifyClientId, `${baseUrl(await headers())}/api/shopify/callback`, state), 302);
}
