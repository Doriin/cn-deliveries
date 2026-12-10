import { headers } from "next/headers";
import { authenticate, cancelFromShop, shipmentJson } from "@/lib/shopConnections";
import { baseUrl } from "@/lib/shopApi";
import { apiError, isApiError } from "../../../respond";

/** The shop cancels the order; refused once the courier has picked the parcel up. */
export async function POST(req: Request, { params }: { params: Promise<{ trackingNo: string }> }) {
  const caller = await authenticate(req);
  if (isApiError(caller)) return apiError(caller);
  const s = await cancelFromShop(caller, (await params).trackingNo);
  if (isApiError(s)) return apiError(s);
  return Response.json({ shipment: shipmentJson(s, baseUrl(await headers())) });
}
