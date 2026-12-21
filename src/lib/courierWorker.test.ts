import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { todayMD } from "./dates";

/** public/courier-sw.js, run against a pretended browser: what the phone keeps for a day without signal, and what it lets go. */
const code = readFileSync("public/courier-sw.js", "utf8");
const ORIGIN = "https://tms.test";
const HTML = (what: string) => `<html><script src="/_next/static/chunks/main-1.js"></script>${what}<script>self.__next_f.push([1,"static/chunks/app/courier/page-2.js"])</script></html>`;

type Reply = { status?: number; body?: string; type?: string };

function browser() {
  const stores = new Map<string, Map<string, Response>>();
  const key = (r: string | { url: string }) => new URL(typeof r === "string" ? r : r.url, ORIGIN).pathname;
  const cache = (m: Map<string, Response>) => ({
    match: async (r: string | { url: string }) => m.get(key(r))?.clone(),
    put: async (r: string | { url: string }, v: Response) => void m.set(key(r), v),
    delete: async (r: string | { url: string }) => m.delete(key(r)),
  });
  const caches = {
    open: async (n: string) => cache(stores.get(n) ?? stores.set(n, new Map()).get(n)!),
    has: async (n: string) => stores.has(n),
    delete: async (n: string) => stores.delete(n),
    match: async (r: string | { url: string }, o: { cacheName: string }) => stores.get(o.cacheName)?.get(key(r))?.clone(),
  };
  const world = { signal: true, asked: [] as string[], replies: {} as Record<string, Reply>, hang: false, slow: false };
  const fetch = async (r: string | { url: string }) => {
    const path = key(r);
    if (!world.signal) throw new TypeError("Failed to fetch");
    if (world.hang) return new Promise(() => {});
    if (world.slow) await new Promise((r) => setTimeout(r, 20));
    world.asked.push(path);
    const { status = 200, body = HTML(`online ${path}`), type } = world.replies[path] ?? {};
    const res = new Response(body, { status, headers: { "content-type": "text/html", "content-encoding": "gzip" } });
    return type ? Object.defineProperty(res, "type", { value: type }) : res;
  };
  const on: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (n: string, f: (e: unknown) => void) => (on[n] = f), location: new URL(`${ORIGIN}/courier-sw.js`), skipWaiting: async () => {}, clients: { claim: async () => {} } };
  // Waiting for a slow answer takes no time here.
  vm.runInNewContext(code, { self, caches, fetch, Response, Headers, URL, Intl, Date, setTimeout: (f: () => void) => setTimeout(f, 0), clearTimeout, console });

  const get = async (path: string, o: { mode?: string; headers?: Record<string, string>; method?: string } = {}) => {
    let answer: Promise<Response> | undefined;
    on.fetch!({ request: { url: ORIGIN + path, method: o.method ?? "GET", mode: o.mode ?? "navigate", headers: new Headers(o.headers) }, respondWith: (p: Promise<Response>) => (answer = p), waitUntil: () => {} });
    return answer ? (await answer).text() : "left to the browser";
  };
  const say = async (data: unknown) => {
    const waits: Promise<unknown>[] = [];
    const told: { type: string; paths: string[] }[] = [];
    on.message!({ data, source: { postMessage: (m: never) => told.push(m) }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    return told.at(-1)?.paths ?? null;
  };
  const kept = () => [...(stores.get("cn-courier-day")?.keys() ?? [])].filter((k) => k.startsWith("/courier") && !k.includes("__")).sort();
  return { world, get, say, kept, stores };
}
const day = todayMD();
const keep = (over: object = {}) => ({ type: "keep", user: "andrei", day, pages: [{ path: "/courier/offline", stamp: "1" }, { path: "/courier", stamp: "1" }, { path: "/courier/s/a", stamp: "1" }], ...over });

describe("the driver app without signal", () => {
  it("opens the day's screens, with everything they load", async () => {
    const b = browser();
    expect(await b.say(keep())).toEqual(["/courier/offline", "/courier", "/courier/s/a"]);
    b.world.signal = false;
    expect(await b.get("/courier")).toContain("online /courier");
    expect(await b.get("/courier/s/a")).toContain("online /courier/s/a");
    expect(await b.get("/_next/static/chunks/main-1.js", { mode: "no-cors" })).toContain("online /_next/static/chunks/main-1.js");
    expect(await b.get("/_next/static/chunks/app/courier/page-2.js", { mode: "no-cors" })).toContain("page-2.js");
  });

  it("says so on a screen the phone does not have", async () => {
    const b = browser();
    await b.say(keep());
    b.world.signal = false;
    expect(await b.get("/courier/s/other")).toContain("online /courier/offline");
  });

  it("always shows the server's screen when it answers, and the kept one when it does not in time", async () => {
    const b = browser();
    await b.say(keep());
    b.world.replies["/courier"] = { body: "fresh" };
    expect(await b.get("/courier")).toBe("fresh");
    b.world.replies["/courier"] = { status: 502, body: "restarting" };
    expect(await b.get("/courier")).toContain("online /courier");
    b.world.hang = true;
    expect(await b.get("/courier")).toContain("online /courier");
  });

  it("gives up a tap on a parcel once, not a second time when the app opens the screen anew", async () => {
    const b = browser();
    await b.say(keep());
    b.world.hang = true;
    await expect(b.get("/courier/s/a", { mode: "cors", headers: { rsc: "1" } })).rejects.toThrow("too slow");
    b.world.asked = [];
    b.world.hang = false;
    expect(await b.get("/courier/s/a")).toContain("online /courier/s/a");
    expect(b.world.asked).toEqual([]);
    // Only that time: the next one is asked from the server again.
    await b.get("/courier/s/a");
    expect(b.world.asked).toEqual(["/courier/s/a"]);
  });

  it("lets a refresh of the screen take as long as it needs", async () => {
    const b = browser();
    await b.say(keep());
    b.world.slow = true;
    const refresh = { mode: "cors", headers: { rsc: "1", "next-router-state-tree": encodeURIComponent('["",{},null,"refetch"]') } };
    expect(await b.get("/courier", refresh)).toBe("left to the browser");
    await expect(b.get("/courier", { mode: "cors", headers: { rsc: "1" } })).rejects.toThrow("too slow");
  });

  it("asks again only for the screens that changed, and drops the ones no longer on the list", async () => {
    const b = browser();
    await b.say(keep());
    b.world.asked = [];
    await b.say(keep({ pages: [{ path: "/courier/offline", stamp: "1" }, { path: "/courier", stamp: "2" }] }));
    expect(b.world.asked).toEqual(["/courier"]);
    expect(b.kept()).toEqual(["/courier", "/courier/offline"]);
  });

  it("leaves everything that is not the driver app to the browser", async () => {
    const b = browser();
    await b.say(keep());
    for (const path of ["/couriers", "/couriers/a", "/", "/api/health", "/login"]) expect(await b.get(path)).toBe("left to the browser");
    expect(await b.get("/courier", { method: "POST" })).toBe("left to the browser");
  });
});

describe("what the phone lets go", () => {
  it("everything, once the driver is signed out", async () => {
    const b = browser();
    await b.say(keep());
    await b.say({ type: "forget" });
    expect(b.stores.size).toBe(0);
  });

  it("everything, when the server sends to the sign-in page", async () => {
    const b = browser();
    await b.say(keep());
    b.world.replies["/courier"] = { type: "opaqueredirect" };
    await b.get("/courier");
    expect(b.stores.size).toBe(0);
    await b.say(keep());
    expect(b.stores.size).toBe(0);
  });

  it("another driver's day", async () => {
    const b = browser();
    await b.say(keep());
    await b.say(keep({ user: "sergiu", pages: [{ path: "/courier", stamp: "1" }] }));
    expect(b.kept()).toEqual(["/courier"]);
  });

  it("yesterday's, even if there is no signal", async () => {
    const b = browser();
    await b.say(keep({ day: "2020-01-01" }));
    b.world.signal = false;
    await expect(b.get("/courier")).rejects.toThrow();
    expect(b.stores.size).toBe(0);
  });
});
