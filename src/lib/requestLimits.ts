/**
 * Photos, signatures and documents (up to 22 MB) come only from signed-in people. Everything sent without a session is
 * small: sign-in, the tracking check, shop API orders, Shopify webhooks. So the proxy (`src/proxy.ts`) turns away a larger body,
 * or one of unknown size, before it is read.
 */
export const MAX_ANONYMOUS_BODY = 1_000_000;

export function anonymousBodyRefused(method: string, contentLength: string | null, transferEncoding: string | null): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  if (transferEncoding) return true;
  if (contentLength === null) return false;
  const bytes = Number(contentLength);
  return !Number.isFinite(bytes) || bytes < 0 || bytes > MAX_ANONYMOUS_BODY;
}
