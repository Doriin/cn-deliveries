import { headers } from "next/headers";
import { todayMD } from "@/lib/dates";
import { db } from "@/lib/db";
import { authenticate, findByTracking, shipmentJson, updateFromShop } from "@/lib/shopConnections";
import { baseUrl, parseShopOrder } from "@/lib/shopApi";
import { apiError, isApiError, jsonBody } from "../../respond";

export async function GET(req: Request, { params }: { params: Promise<{ trackingNo: string }> }) {
  const caller = await authenticate(req);
  if (isApiError(caller)) return apiError(caller);
  const s = await findByTracking(caller, (await params).trackingNo);
  if (!s) return apiError({ code: "notFound" });
  return Response.json({ shipment: shipmentJson(s, baseUrl(await headers())) });
}

/**
 * The order as the shop has it now, same body as when it was sent. `change`: "applied", "none", or "review" when the parcel was
 * already picked up, so nothing changed and the office decides. Never makes an order.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ trackingNo: string }> }) {
  const caller = await authenticate(req);
  if (isApiError(caller)) return apiError(caller);
  const body = await jsonBody(req);
  if (body === undefined) return apiError({ code: "invalidJson" });
  const { trackingNo } = await params;
  const s = await findByTracking(caller, trackingNo);
  if (!s) return apiError({ code: "notFound" });
  const { desiredDate } = await db.shipment.findUniqueOrThrow({ where: { id: s.id }, select: { desiredDate: true } });
  const order = parseShopOrder(body, todayMD(), desiredDate);
  if (isApiError(order)) return apiError(order);
  const result = await updateFromShop(caller, s.trackingNo, order);
  if (isApiError(result)) return apiError(result);
  return Response.json({ shipment: shipmentJson(result.shipment, baseUrl(await headers())), change: result.change });
}
