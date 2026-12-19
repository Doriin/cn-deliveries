/** What the office and the user see about a signed-in device. Pure rules. */

/** "iPhone · Safari", "Windows · Chrome": enough to recognise a device, no version numbers. */
export function deviceLabel(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  const system =
    /iPhone/.test(ua) ? "iPhone"
    : /iPad/.test(ua) ? "iPad"
    : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "Mac"
    : /CrOS/.test(ua) ? "ChromeOS"
    : /Linux/.test(ua) ? "Linux"
    : null;
  const browser =
    /Edg\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /YaBrowser/.test(ua) ? "Yandex"
    : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /Chrome|CriOS/.test(ua) ? "Chrome"
    : /Safari/.test(ua) ? "Safari"
    : null;
  return [system, browser].filter(Boolean).join(" · ");
}

/**
 * The visitor's address. Behind the HTTPS proxy (Caddy) the last X-Forwarded-For entry is the one the proxy added;
 * earlier ones are whatever the visitor sent and prove nothing.
 */
export function clientIp(h: { get(name: string): string | null }): string {
  const forwarded = h.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return (forwarded?.at(-1) ?? h.get("x-real-ip") ?? "unknown").slice(0, 64);
}
