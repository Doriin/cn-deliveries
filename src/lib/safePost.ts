import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/** Sends JSON to an address a client gave us, refusing this server's own network unless `ALLOW_PRIVATE_WEBHOOKS=1`. */

// Every range that is not a plain public address (IANA special-purpose registries): private networks, this host, link-local
// (cloud metadata), carrier NAT, benchmarking, documentation, multicast and reserved; in IPv6 also the ranges that carry an
// IPv4 address inside (NAT64, 6to4, Teredo), which could lead back to one of these. IPv4-mapped IPv6 (::ffff:a.b.c.d)
// is checked against the IPv4 list by BlockList itself.
const PRIVATE = new net.BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
  ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) PRIVATE.addSubnet(ip, bits, "ipv4");
for (const [ip, bits] of [
  ["::", 96], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 32], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) PRIVATE.addSubnet(ip, bits, "ipv6");

export function isPrivateIp(ip: string): boolean {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (mapped) return PRIVATE.check(mapped, "ipv4");
  return PRIVATE.check(ip, net.isIPv6(ip) ? "ipv6" : "ipv4");
}

const allowPrivate = () => process.env.ALLOW_PRIVATE_WEBHOOKS === "1" || process.env.NODE_ENV !== "production";

/** DNS lookup that refuses private addresses at connect time, so a name cannot point elsewhere after a check. */
const guardedLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = (addresses as dns.LookupAddress[]).filter((a) => allowPrivate() || !isPrivateIp(a.address));
    if (!list.length) return callback(Object.assign(new Error(`blocked address for ${hostname}`), { code: "EBLOCKED" }), "", 0);
    if ((options as dns.LookupOptions).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
};

export type PostResult = { status: number } | { error: string };

export function safePost(url: string, body: string, headers: Record<string, string>, timeoutMs = 10_000): Promise<PostResult> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return Promise.resolve({ error: "invalid address" });
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return Promise.resolve({ error: "invalid address" });
  if (net.isIP(u.hostname.replace(/^\[|\]$/g, "")) && !allowPrivate() && isPrivateIp(u.hostname.replace(/^\[|\]$/g, ""))) return Promise.resolve({ error: "blocked address" });
  const lib = u.protocol === "https:" ? https : http;
  return new Promise((resolve) => {
    const req = lib.request(
      u,
      { method: "POST", lookup: guardedLookup, timeout: timeoutMs, headers: { ...headers, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), "User-Agent": "CN-Deliveries/1.0" } },
      (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode ?? 0 }));
        res.on("error", () => resolve({ status: res.statusCode ?? 0 }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (e: NodeJS.ErrnoException) => resolve({ error: e.code === "EBLOCKED" ? "blocked address" : e.message === "timeout" ? "timeout" : (e.code ?? "network error") }));
    req.end(body);
  });
}
