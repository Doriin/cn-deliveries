import { authenticate } from "@/lib/shopConnections";
import { platformSlug } from "@/lib/shopApi";
import { apiError, isApiError } from "../respond";

export async function GET(req: Request) {
  const caller = await authenticate(req);
  if (isApiError(caller)) return apiError(caller);
  return Response.json({
    client: { name: caller.client.name },
    connection: { platform: caller.platform ? platformSlug(caller.platform) : null, shopUrl: caller.shopUrl, webhookUrl: caller.webhookUrl },
  });
}
