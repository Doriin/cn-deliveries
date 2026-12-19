import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { DESIGN_PREVIEW_HEADER } from "@/lib/design";
import { anonymousBodyRefused } from "@/lib/requestLimits";

const PUBLIC = ["/login", "/track", "/api/health", "/api/v1", "/api/shopify", "/manifest.webmanifest", "/icons", "/brand"];
/** All a client can open. Guarded here as well as in the pages: a page can be fetched without the layout that checks its user. */
const CLIENT_PAGES = ["/portal", "/security", "/api/files", "/forbidden"];

const under = (pathname: string, pages: string[]) => pages.some((p) => pathname === p || pathname.startsWith(p + "/"));

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session && anonymousBodyRefused(req.method, req.headers.get("content-length"), req.headers.get("transfer-encoding"))) {
    return new NextResponse(null, { status: 413 });
  }
  if (under(pathname, PUBLIC)) return NextResponse.next();
  if (!session) {
    // A form sent after the session ended: the action itself answers with a redirect to /login that the page can follow.
    // Redirecting the POST here would hand the page HTML it cannot read and break it.
    if (req.method === "POST" && req.headers.has("next-action")) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (session.role === "CLIENT" && !under(pathname, CLIENT_PAGES)) {
    const url = req.nextUrl.clone();
    url.pathname = "/portal";
    url.search = "";
    return NextResponse.redirect(url);
  }
  // Settings → Design draws each design live in a small frame: `?__design=<id>` renders that design for this one request.
  const preview = req.nextUrl.searchParams.get("__design");
  if (preview) {
    const headers = new Headers(req.headers);
    headers.set(DESIGN_PREVIEW_HEADER, preview);
    return NextResponse.next({ request: { headers } });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|webp|jpg|ico|woff2)$).*)"],
};
