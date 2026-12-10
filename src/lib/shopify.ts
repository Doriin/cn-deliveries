import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { ShipmentStatus, ShopConnection } from "@prisma/client";
import { db } from "./db";
import { checkOrder } from "./portal";
import { apiShipment, type ApiError, type ApiShipmentRow, type ShopOrder } from "./shopApi";
import { normalizePhone } from "./text";

/** The Shopify app: one app per store (custom distribution), its install, the orders it sends and the fulfillments we write back. */

export const SHOPIFY_API_VERSION = "2026-10";
export const SHOPIFY_SCOPES = "read_orders,write_merchant_managed_fulfillment_orders,write_fulfillments";
export const SHOPIFY_TOPICS = ["ORDERS_CREATE", "ORDERS_CANCELLED", "APP_UNINSTALLED"] as const;

export const isShopDomain = (shop: string | null | undefined): shop is string => !!shop && /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop);

/** "Magazin.myshopify.com/" or "https://magazin.myshopify.com" → "magazin.myshopify.com". */
export function shopDomain(input: string): string | null {
  const d = input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return isShopDomain(d) ? d : null;
}

const sealKey = () => createHash("sha256").update(`${process.env.SESSION_SECRET ?? ""}:shopify`).digest();

/** Secrets and tokens are kept encrypted (AES-256-GCM). */
export function seal(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", sealKey(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function unseal(sealed: string | null): string | null {
  if (!sealed) return null;
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", sealKey(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function sameHex(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Shopify's signature on the install and callback addresses: every parameter but `hmac`, sorted, `k=v` joined by `&`. */
export function validQueryHmac(params: URLSearchParams, secret: string): boolean {
  const hmac = params.get("hmac");
  if (!hmac) return false;
  const msg = [...params.entries()].filter(([k]) => k !== "hmac").sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join("&");
  return sameHex(createHmac("sha256", secret).update(msg).digest("hex"), hmac);
}

/** `X-Shopify-Hmac-Sha256`: base64 HMAC-SHA256 of the raw body. */
export function validWebhookHmac(raw: Buffer, header: string | null, secret: string): boolean {
  return !!header && sameHex(createHmac("sha256", secret).update(raw).digest("base64"), header);
}

export function authorizeUrl(shop: string, clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: clientId, scope: SHOPIFY_SCOPES, redirect_uri: redirectUri, state });
  return `https://${shop}/admin/oauth/authorize?${q}`;
}

type Tokens = { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };

async function tokenRequest(shop: string, form: Record<string, string>): Promise<Tokens> {
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Shopify token HTTP ${res.status}`);
  const t = (await res.json()) as Tokens;
  if (!t.access_token) throw new Error("Shopify sent no token");
  return t;
}

const tokenData = (t: Tokens) => ({
  shopifyToken: seal(t.access_token),
  shopifyRefreshToken: t.refresh_token ? seal(t.refresh_token) : null,
  shopifyTokenExpiresAt: t.expires_in ? new Date(Date.now() + t.expires_in * 1000) : null,
  shopifyScopes: t.scope ?? undefined,
});

/** The install's code becomes an expiring offline token. */
export async function exchangeCode(conn: ShopConnection, code: string) {
  const t = await tokenRequest(conn.shopifyDomain!, { client_id: conn.shopifyClientId!, client_secret: unseal(conn.shopifyClientSecret)!, code, expiring: "1" });
  return db.shopConnection.update({ where: { id: conn.id }, data: { ...tokenData(t), shopifyState: null, revokedAt: null, lastUsedAt: new Date() } });
}

/** A valid access token, refreshed when it is about to expire. */
async function accessToken(conn: ShopConnection): Promise<string> {
  const token = unseal(conn.shopifyToken);
  if (!token) throw new Error("Shopify app not installed");
  if (!conn.shopifyTokenExpiresAt || conn.shopifyTokenExpiresAt.getTime() - Date.now() > 5 * 60_000) return token;
  const refresh = unseal(conn.shopifyRefreshToken);
  if (!refresh) throw new Error("Shopify token expired");
  const t = await tokenRequest(conn.shopifyDomain!, { client_id: conn.shopifyClientId!, client_secret: unseal(conn.shopifyClientSecret)!, grant_type: "refresh_token", refresh_token: refresh });
  await db.shopConnection.update({ where: { id: conn.id }, data: tokenData(t) });
  return t.access_token;
}

export async function graphql<T>(conn: ShopConnection, query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://${conn.shopifyDomain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await accessToken(conn) },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Shopify HTTP ${res.status}`);
  const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join("; ").slice(0, 200));
  return json.data as T;
}

type UserErrors = { userErrors: { message: string }[] };
const failIf = (r: UserErrors) => {
  if (r.userErrors.length) throw new Error(r.userErrors.map((e) => e.message).join("; ").slice(0, 200));
};

/** Asks Shopify to tell us about new and cancelled orders and about the app being removed. */
export async function subscribeWebhooks(conn: ShopConnection, callbackUrl: string) {
  const existing = await graphql<{ webhookSubscriptions: { nodes: { topic: string; endpoint: { callbackUrl?: string } }[] } }>(
    conn,
    "query { webhookSubscriptions(first: 50) { nodes { topic endpoint { ... on WebhookHttpEndpoint { callbackUrl } } } } }",
    {},
  );
  for (const topic of SHOPIFY_TOPICS) {
    if (existing.webhookSubscriptions.nodes.some((n) => n.topic === topic && n.endpoint.callbackUrl === callbackUrl)) continue;
    const r = await graphql<{ webhookSubscriptionCreate: UserErrors }>(
      conn,
      "mutation($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) { webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) { userErrors { message } } }",
      { topic, sub: { callbackUrl, format: "JSON" } },
    );
    failIf(r.webhookSubscriptionCreate);
  }
}

type Address = { name?: string; first_name?: string; last_name?: string; phone?: string | null; address1?: string | null; address2?: string | null; city?: string | null };
export type ShopifyOrderPayload = {
  id: number | string;
  name?: string;
  note?: string | null;
  currency?: string;
  financial_status?: string;
  total_outstanding?: string;
  total_weight?: number;
  phone?: string | null;
  customer?: { phone?: string | null } | null;
  shipping_lines?: { title?: string; code?: string | null }[];
  shipping_address?: Address | null;
  billing_address?: Address | null;
  line_items?: { name?: string; title?: string; quantity?: number; requires_shipping?: boolean }[];
};

/** Whether the buyer picked our delivery: a shipping rate whose name mentions CN Deliveries. */
export const usesCnDelivery = (o: ShopifyOrderPayload): boolean =>
  (o.shipping_lines ?? []).some((l) => /cn[\s-]*deliver/i.test(`${l.title ?? ""} ${l.code ?? ""}`));

const UNPAID = ["pending", "partially_paid", "authorized"];

/** A Shopify order as our shop order, or why it cannot be one. */
export function fromShopifyOrder(o: ShopifyOrderPayload, today: string): ShopOrder | ApiError {
  const a = o.shipping_address ?? o.billing_address ?? {};
  const name = (a.name || [a.first_name, a.last_name].filter(Boolean).join(" ")).trim();
  const phone = a.phone || o.shipping_address?.phone || o.billing_address?.phone || o.phone || o.customer?.phone || "";
  const address = [a.address1, a.address2].filter(Boolean).join(", ").trim();
  const due = UNPAID.includes(o.financial_status ?? "") ? Math.round(Number(o.total_outstanding ?? 0) * 100) : 0;
  const codAmount = Number.isFinite(due) && due > 0 ? due : 0;
  if (codAmount > 0 && (o.currency ?? "MDL").toUpperCase() !== "MDL") return { code: "currencyNotMdl", field: "currency" };
  const contents = (o.line_items ?? []).filter((l) => l.requires_shipping !== false).map((l) => `${l.quantity ?? 1} x ${l.name ?? l.title ?? ""}`.trim()).join(", ");
  const order = {
    senderAddress: null,
    recipientName: name,
    recipientPhone: phone ? normalizePhone(phone) : "",
    backupPhone: null,
    recipientAddress: address,
    recipientLocality: a.city?.trim() || null,
    weightGrams: Math.max(0, Math.round(o.total_weight ?? 0)),
    pieces: 1,
    type: "PARCEL" as const,
    contents: contents ? contents.slice(0, 500) : null,
    codAmount,
    desiredDate: null,
    notes: o.note?.trim() ? o.note.trim().slice(0, 500) : null,
  };
  const err = checkOrder(order, today);
  if (err) return { code: err };
  return { order, externalRef: String(o.id), externalNumber: o.name ?? null, pickupAddress: null };
}

/** Shopify's delivery step for our status, when there is one. */
export function fulfillmentEvent(status: ShipmentStatus): string | null {
  const map: Partial<Record<ShipmentStatus, string>> = {
    PICKED_UP: "CARRIER_PICKED_UP",
    AT_WAREHOUSE: "IN_TRANSIT",
    OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
    FAILED_ATTEMPT: "ATTEMPTED_DELIVERY",
    DELIVERED: "DELIVERED",
    REFUSED: "FAILURE",
  };
  return map[status] ?? null;
}

const BEFORE_PICKUP: ShipmentStatus[] = ["NEW", "CONFIRMED", "CANCELLED"];

export type PushOutcome = { ok: boolean; error?: string; final?: boolean; fulfillment?: string };

/** After pickup the Shopify order is marked fulfilled with our tracking link (Shopify emails the buyer); later steps follow as events. */
export async function shopifyPush(conn: ShopConnection, s: ApiShipmentRow & { shopFulfillment: string | null }, baseUrl: string): Promise<PushOutcome> {
  if (BEFORE_PICKUP.includes(s.status) || !s.externalRef) return { ok: true };
  if (!conn.shopifyToken) return { ok: false, error: "Shopify app not installed" };
  let fulfillment = s.shopFulfillment;
  try {
    if (!fulfillment) fulfillment = await fulfil(conn, s, baseUrl);
    const status = fulfillmentEvent(s.status);
    if (status) {
      const r = await graphql<{ fulfillmentEventCreate: UserErrors }>(
        conn,
        "mutation($e: FulfillmentEventInput!) { fulfillmentEventCreate(fulfillmentEvent: $e) { userErrors { message } } }",
        { e: { fulfillmentId: fulfillment, status, happenedAt: s.updatedAt.toISOString() } },
      );
      failIf(r.fulfillmentEventCreate);
    }
    return { ok: true, fulfillment };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Shopify error", fulfillment: fulfillment ?? undefined };
  }
}

async function fulfil(conn: ShopConnection, s: ApiShipmentRow, baseUrl: string): Promise<string> {
  const orderId = `gid://shopify/Order/${s.externalRef}`;
  const tracking = apiShipment(s, baseUrl);
  const data = await graphql<{ order: { fulfillments: { id: string; trackingInfo: { number: string | null }[] }[]; fulfillmentOrders: { nodes: { id: string; status: string }[] } } | null }>(
    conn,
    "query($id: ID!) { order(id: $id) { fulfillments(first: 20) { id trackingInfo(first: 5) { number } } fulfillmentOrders(first: 20) { nodes { id status } } } }",
    { id: orderId },
  );
  if (!data.order) throw new Error("order not found in Shopify");
  const ours = data.order.fulfillments.find((f) => f.trackingInfo.some((t) => t.number === s.trackingNo));
  if (ours) return ours.id;
  const open = data.order.fulfillmentOrders.nodes.filter((n) => n.status === "OPEN" || n.status === "IN_PROGRESS");
  if (!open.length) throw new Error("nothing left to fulfil in Shopify");
  const r = await graphql<{ fulfillmentCreate: UserErrors & { fulfillment: { id: string } | null } }>(
    conn,
    "mutation($f: FulfillmentInput!) { fulfillmentCreate(fulfillment: $f) { fulfillment { id } userErrors { message } } }",
    {
      f: {
        lineItemsByFulfillmentOrder: open.map((n) => ({ fulfillmentOrderId: n.id })),
        trackingInfo: { company: "CN Deliveries", number: s.trackingNo, url: tracking.trackingUrl },
        notifyCustomer: true,
      },
    },
  );
  failIf(r.fulfillmentCreate);
  return r.fulfillmentCreate.fulfillment!.id;
}
