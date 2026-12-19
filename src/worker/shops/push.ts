import type { ShopConnection } from "@prisma/client";
import { db } from "@/lib/db";
import { safePost } from "@/lib/safePost";
import { pushDelay, signPush } from "@/lib/shopApi";
import { SHIPMENT_ROW, shipmentJson, toRow } from "@/lib/shopConnections";
import { shopifyPush, type PushOutcome } from "@/lib/shopify";

/** Sends each status change to the shop that sent the order, retrying for about a day when the shop does not answer. */

const base = () => process.env.PUBLIC_URL?.replace(/\/+$/, "") || "http://localhost:3000"; // required on the live server (src/lib/config.ts)

/** The shop to tell: the order's own connection, or the one that replaced its key. */
async function target(conn: ShopConnection): Promise<ShopConnection | null> {
  if (!conn.revokedAt) return conn;
  if (!conn.shopUrl && !conn.shopifyDomain) return null;
  return db.shopConnection.findFirst({
    where: { clientId: conn.clientId, revokedAt: null, ...(conn.shopifyDomain ? { shopifyDomain: conn.shopifyDomain } : { shopUrl: conn.shopUrl }) },
    orderBy: { createdAt: "desc" },
  });
}


async function sendWebhook(conn: ShopConnection, body: string): Promise<PushOutcome> {
  const ts = Math.floor(Date.now() / 1000);
  const res = await safePost(conn.webhookUrl!, body, { "X-CN-Timestamp": String(ts), "X-CN-Signature": signPush(conn.webhookSecret, ts, body) });
  if ("error" in res) return { ok: false, error: res.error };
  if (res.status >= 200 && res.status < 300) return { ok: true };
  return { ok: false, error: `HTTP ${res.status}`, final: res.status === 404 || res.status === 410 };
}

export async function pushShopUpdates(now = new Date()) {
  const due = await db.shipment.findMany({
    where: { shopNeedsPush: true, OR: [{ shopPushAfter: null }, { shopPushAfter: { lte: now } }] },
    select: { ...SHIPMENT_ROW, shopPushTries: true, shopFulfillment: true, connection: true },
    orderBy: { updatedAt: "asc" },
    take: 100,
  });
  let sent = 0;
  for (const s of due) {
    const conn = s.connection && (await target(s.connection));
    // Only clear what was sent: a status set meanwhile stays queued.
    const unchanged = { id: s.id, status: s.status, statusReason: s.statusReason, shopPushTries: s.shopPushTries };
    if (!conn || (!conn.webhookUrl && !conn.shopifyDomain)) {
      await db.shipment.updateMany({ where: unchanged, data: { shopNeedsPush: false, shopPushTries: 0, shopPushAfter: null } });
      continue;
    }
    let out: PushOutcome;
    try {
      out = conn.shopifyDomain
        ? await shopifyPush(conn, { ...toRow(s), shopFulfillment: s.shopFulfillment }, base())
        : await sendWebhook(conn, JSON.stringify({ event: "shipment.updated", shipment: shipmentJson(s, base()) }));
    } catch (e) {
      out = { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "error" };
    }
    if (out.fulfillment && out.fulfillment !== s.shopFulfillment) await db.shipment.update({ where: { id: s.id }, data: { shopFulfillment: out.fulfillment } });
    if (out.ok) {
      sent += 1;
      await db.shipment.updateMany({ where: unchanged, data: { shopNeedsPush: false, shopPushTries: 0, shopPushAfter: null } });
      await db.shopConnection.update({ where: { id: conn.id }, data: { lastPushAt: new Date(), lastPushError: null } });
      continue;
    }
    const tries = s.shopPushTries + 1;
    const wait = out.final ? null : pushDelay(tries);
    await db.shipment.updateMany({
      where: unchanged,
      data: wait === null ? { shopNeedsPush: false, shopPushTries: tries, shopPushAfter: null } : { shopPushTries: tries, shopPushAfter: new Date(now.getTime() + wait * 60_000) },
    });
    await db.shopConnection.update({ where: { id: conn.id }, data: { lastPushError: `${s.trackingNo}: ${out.error ?? "error"}`.slice(0, 300) } });
  }
  if (due.length) console.log(`[shops] ${sent}/${due.length} status updates sent`);
}
