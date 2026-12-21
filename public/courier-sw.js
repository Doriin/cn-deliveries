/*
 * The driver app without signal. It keeps the screens of one day for one driver (addresses, phones, amounts), and shows them
 * when the server does not answer. The app says what to keep (src/app/courier/KeepDay.tsx); the steps the driver makes are not
 * here but in src/components/courier/outbox.ts. Everything is deleted on sign-out, for another driver, and the next day.
 * Tested by src/lib/courierWorker.test.ts.
 */
const CACHE = "cn-courier-day";
/** Whose day it is, and the stamp each screen was kept with. */
const ABOUT = "/courier/__about";
const OFFLINE = "/courier/offline";
/** How long to wait for the server when the phone has the screen. */
const WAIT_MS = 4000;

/** The screen the app has just stopped waiting for, and is about to open anew. */
let gaveUp = null;
/** A newer list of screens, or a sign-out, stops the download in progress. */
let round = 0;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Chisinau", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

async function forget() {
  round += 1;
  await caches.delete(CACHE);
}

async function about() {
  const r = await caches.match(ABOUT, { cacheName: CACHE });
  return r ? r.json() : null;
}

/** The screen as it was kept, if it is still of today. */
async function kept(path) {
  const a = await about();
  if (!a) return undefined;
  if (a.day !== today()) {
    await forget();
    return undefined;
  }
  return caches.match(path, { cacheName: CACHE });
}

function within(ms, answer) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("too slow")), ms);
    answer.then(resolve, reject).finally(() => clearTimeout(t));
  });
}

/** The scripts and styles a screen names, in its tags and in the data it starts from. */
const assetsOf = (html) => new Set([...html.matchAll(/static\/(?:chunks|css|media)\/[^"'\\\s)?]+/g)].map((m) => `/_next/${m[0]}`));

/** What the server sent, as it is after unpacking. */
async function copy(r, body) {
  const headers = new Headers(r.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  return new Response(body ?? (await r.blob()), { status: r.status, headers });
}

async function keep({ user, day, pages }, tell) {
  round += 1;
  const mine = round;
  const before = await about();
  if (before && (before.user !== user || before.day !== day)) await caches.delete(CACHE);
  const cache = await caches.open(CACHE);
  const stamps = before && before.user === user && before.day === day ? before.stamps : {};
  const save = () => cache.put(ABOUT, new Response(JSON.stringify({ user, day, stamps })));
  for (const path of Object.keys(stamps)) {
    if (pages.some((p) => p.path === path)) continue;
    delete stamps[path];
    await cache.delete(path);
  }
  await save();
  tell(Object.keys(stamps));
  for (const { path, stamp } of pages) {
    if (stamps[path] === stamp) continue;
    let html;
    let r;
    try {
      r = await fetch(path, { redirect: "manual", credentials: "same-origin" });
      if (r.type === "opaqueredirect") return forget();
      if (!r.ok) continue;
      html = await r.text();
      for (const a of assetsOf(html)) {
        if (await cache.match(a)) continue;
        const f = await fetch(a);
        if (f.ok) await cache.put(a, await copy(f));
      }
    } catch {
      // No signal: the rest comes with the next list.
      return;
    }
    if (mine !== round) return;
    await cache.put(path, await copy(r, html));
    stamps[path] = stamp;
    await save();
  }
  tell(Object.keys(stamps));
}

/** A screen opened anew: from the server, or the kept one when the server does not answer, or a word that there is no signal. */
async function screen(request, path) {
  const mine = await kept(path);
  // The driver has waited for it once already.
  const again = gaveUp?.path === path && Date.now() - gaveUp.at < 5000;
  gaveUp = null;
  if (mine && again) return mine;
  try {
    const r = await (mine ? within(WAIT_MS, fetch(request)) : fetch(request));
    // Sent to the sign-in page: whoever opens the app next must not see this day.
    if (r.type === "opaqueredirect") await forget();
    if (mine && r.status >= 502 && r.status <= 504) return mine;
    return r;
  } catch (e) {
    const instead = mine ?? (await kept(OFFLINE));
    if (instead) return instead;
    throw e;
  }
}

/** A change of screen inside the app. Given up in time when the phone has the screen: the app then opens it anew, from here. */
async function change(request, path) {
  if (!(await kept(path))) return fetch(request);
  try {
    return await within(WAIT_MS, fetch(request));
  } catch (e) {
    gaveUp = { path, at: Date.now() };
    throw e;
  }
}

/** Scripts, styles and fonts never change under the same name. */
async function asset(request) {
  const mine = await caches.match(request, { cacheName: CACHE });
  if (mine) return mine;
  const r = await fetch(request);
  if (r.ok && (await caches.has(CACHE))) await (await caches.open(CACHE)).put(request, r.clone());
  return r;
}

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin) return;
  if (pathname.startsWith("/_next/static/")) return e.respondWith(asset(request));
  // Not "/couriers", which belongs to the office.
  if (pathname !== "/courier" && !pathname.startsWith("/courier/")) return;
  if (request.mode === "navigate") return e.respondWith(screen(request, pathname));
  if (!request.headers.has("rsc")) return;
  // A refresh of the screen already shown (`router.refresh()`) keeps nobody waiting, so it may take long.
  if (request.headers.get("next-router-state-tree")?.includes("refetch")) return;
  e.respondWith(change(request, pathname));
});

self.addEventListener("message", (e) => {
  if (e.data?.type === "forget") e.waitUntil(forget());
  if (e.data?.type === "keep") e.waitUntil(keep(e.data, (paths) => e.source?.postMessage({ type: "kept", paths })));
});
