import { headers } from "next/headers";
import { authenticate, findByTracking, shipmentJson } from "@/lib/shopConnections";
import { baseUrl } from "@/lib/shopApi";
import { apiError, isApiError } from "../../respond";

export async function GET(req: Request, { params }: { params: Promise<{ trackingNo: string }> }) {
  const caller = await authenticate(req);
  if (isApiError(caller)) return apiError(caller);
  const s = await findByTracking(caller, (await params).trackingNo);
  if (!s) return apiError({ code: "notFound" });
  return Response.json({ shipment: shipmentJson(s, baseUrl(await headers())) });
}
