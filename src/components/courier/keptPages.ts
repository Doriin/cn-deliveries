/** The screens the phone can open without signal (public/courier-sw.js). */
let kept = new Set<string>();

/** Whether a screen the app no longer holds can still be opened without signal. */
export const opensWithoutSignal = (path: string) => kept.has(path);

export type KeptPage = { path: string; /** Changes when the screen does. */ stamp: string };

/** The worker once it runs. Not `serviceWorker.ready`: after a sign-in the page is still the one opened at /login, outside its scope, and that never comes. */
function running(r: ServiceWorkerRegistration): Promise<ServiceWorker | null> {
  const w = r.installing ?? r.waiting ?? r.active;
  if (!w || w.state === "activated") return Promise.resolve(w);
  return new Promise((resolve) => {
    w.addEventListener("statechange", () => {
      if (w.state === "activated") resolve(w);
      // A newer one that could not be installed: the one before it goes on.
      if (w.state === "redundant") resolve(r.active);
    });
  });
}

/** Tells the phone which screens to keep today. Only in production: a dev server changes its files under the same names. */
export function keepPages(day: { user: string; day: string; pages: KeptPage[] }): () => void {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return () => {};
  const worker = navigator.serviceWorker;
  let stopped = false;
  const heard = (e: MessageEvent) => {
    if (e.data?.type === "kept") kept = new Set(e.data.paths);
  };
  worker.addEventListener("message", heard);
  void worker
    .register("/courier-sw.js", { scope: "/courier", updateViaCache: "none" })
    .then(running)
    .then((w) => !stopped && w?.postMessage({ type: "keep", ...day }))
    // Without signal the worker that is already there goes on; a phone that has none works as before.
    .catch(() => {});
  worker.startMessages();
  return () => {
    stopped = true;
    worker.removeEventListener("message", heard);
  };
}

/** On sign-out: nothing of the day stays on the phone. */
export async function forgetPages(): Promise<void> {
  kept = new Set();
  try {
    (await navigator.serviceWorker?.getRegistration("/courier"))?.active?.postMessage({ type: "forget" });
    await caches.delete("cn-courier-day");
  } catch {
    // No storage, so nothing was kept.
  }
}
