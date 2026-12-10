import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { DESIGN_PREVIEW_HEADER } from "@/lib/design";

const PUBLIC = ["/login", "/track", "/api/health", "/api/v1", "/api/shopify", "/manifest.webmanifest", "/icons"];
/** All a client can open. Guarded here as well as in the pages: a page can be fetched without the layout that checks its user. */
const CLIENT_PAGES = ["/portal", "/api/files", "/forbidden"];

const under = (pathname: string, pages: string[]) => pages.some((p) => pathname === p || pathname.startsWith(p + "/"));

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (under(pathname, PUBLIC)) return NextResponse.next();
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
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
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.svg$).*)"],
};
