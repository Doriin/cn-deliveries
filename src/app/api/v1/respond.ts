import { errorMessage, type ApiError } from "@/lib/shopApi";

const STATUS: Record<string, number> = { invalidKey: 401, notFound: 404, tooLateToChange: 409, orderCancelled: 409, keyInUse: 409, tooManyRequests: 429, invalidJson: 400 };

/** An API error as `{ error: { code, message, field? } }`. */
export function apiError(e: ApiError): Response {
  const status = STATUS[e.code] ?? 422;
  return Response.json({ error: { code: e.code, message: errorMessage(e.code), ...(e.field ? { field: e.field } : {}) } }, { status, headers: status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined });
}

export const isApiError = (v: unknown): v is ApiError => typeof v === "object" && v !== null && "code" in v && !("id" in v);

export async function jsonBody(req: Request): Promise<unknown> {
  const raw = await req.text();
  if (raw.length > 100_000) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
