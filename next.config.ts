import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const dev = process.env.NODE_ENV !== "production";
process.env.BUILD_STAMP ??= Date.now().toString(36);

/**
 * Browser protections for every page and API answer. Everything the app loads is its own (fonts and icons are bundled),
 * so other sites can neither run code in it nor show it in a frame. Next's own inline scripts need 'unsafe-inline';
 * the dev server also needs eval and its websocket. Settings → Aspect previews pages in a same-origin frame.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Tracking links carry the parcel's key: never pass page addresses on to other sites.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // A second local dev server (e.g. a preview on another port) needs its own build folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Names the build: the driver app keeps its screens on the phone and loads them again after an update.
  env: { BUILD_STAMP: process.env.BUILD_STAMP },
  // `next dev` would otherwise write its own instructions into AGENTS.md.
  agentRules: false,
  serverExternalPackages: ["bwip-js", "googleapis"],
  // Delivery photos, signatures and scanned documents (up to 20 MB) are sent through server actions.
  // The proxy (src/proxy.ts) passes the body on, so it needs the same limit or the upload arrives cut short.
  experimental: {
    serverActions: { bodySizeLimit: "22mb" },
    proxyClientMaxBodySize: "22mb",
    agentUpgrade: false,
  },
  // Lets couriers test the app from a phone on the office Wi-Fi during development.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.16.*.*", "*.local"],
  // Design drafts are static pages in public/drafts; this makes /drafts open their index.
  async redirects() {
    return [{ source: "/drafts", destination: "/drafts/index.html", permanent: false }];
  },
  // Not on the design drafts in public/drafts: static mock-ups that load fonts and scripts from other sites.
  async headers() {
    return [{ source: "/((?!drafts/).*)", headers: SECURITY_HEADERS }];
  },
};

export default withNextIntl(nextConfig);
