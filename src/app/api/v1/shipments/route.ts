import { headers } from "next/headers";
import { todayMD } from "@/lib/dates";
import { authenticate, createFromShop, findByRef, shipmentJson } from "@/lib/shopConnections";
import { baseUrl, parseShopOrder } from "@/lib/shopApi";
import { apiError, isApiError, jsonBody } from "../respond";

/** A shop sends an order. The same `externalRef` again is the same order: what the shop changed is taken over (`change`). */
export async function POST(req: Request) {
  const caller = await authenticate(req);
  if (isApiError(caller)) return apiError(caller);
  const body = await jsonBody(req);
  if (body === undefined) return apiError({ code: "invalidJson" });
  const order = parseShopOrder(body, todayMD());
  if (isApiError(order)) return apiError(order);
  const result = await createFromShop(caller, order);
  if (isApiError(result)) return apiError(result);
  return Response.json({ shipment: shipmentJson(result.shipment, baseUrl(await headers())), change: result.change }, { status: result.created ? 201 : 200 });
}

/** `?externalRef=`: the order the shop sent under its own id. */
export async function GET(req: Request) {
  const caller = await authenticate(req);
  if (isApiError(caller)) return apiError(caller);
  const ref = new URL(req.url).searchParams.get("externalRef")?.trim();
  if (!ref) return apiError({ code: "requiredFields", field: "externalRef" });
  const s = await findByRef(caller, ref);
  if (!s) return apiError({ code: "notFound" });
  return Response.json({ shipment: shipmentJson(s, baseUrl(await headers())) });
}
