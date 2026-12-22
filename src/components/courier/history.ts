/** Set while the app goes back over history by itself (after a save), so an open sheet does not also take its own step back. */
export const leaving = { now: false };

/**
 * Set while an open sheet has its step in the phone's history. Kept here and not read from `history.state`: the router
 * writes that over when a save reloads the screen under the sheet.
 */
export const sheetStep = { now: false };

/**
 * Reloads the screen under a sheet that is being closed. The sheet takes its step in the phone's history back as it closes,
 * and the router drops a reload that is still on its way when that happens, so the reload waits for it.
 */
export function reloadUnderSheet(router: { refresh: () => void }) {
  if (sheetStep.now) window.addEventListener("popstate", () => router.refresh(), { once: true });
  else router.refresh();
}
