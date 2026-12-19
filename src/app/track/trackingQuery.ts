/**
 * A tracking number as people type or paste it: "CN-261119-0238", "cn 261119 0238", "2611190238",
 * or a link or message that holds one. Null when there is none.
 */
export function parseTracking(text: string): string | null {
  const up = text.toUpperCase();
  const full = up.match(/CN-\d{6}-\d{4,}/);
  if (full) return full[0];
  const bare = up.replace(/[\s._\-/]/g, "").match(/^(?:CN)?(\d{6})(\d{4,})$/);
  return bare ? `CN-${bare[1]}-${bare[2]}` : null;
}

/** The key of a tracking link pasted whole (`…/track/CN-…?k=…`), so it still opens directly. */
export function trackingKeyIn(text: string): string | null {
  const m = text.match(/[?&]k=([0-9a-f]{16})(?![0-9a-f])/i);
  return m ? m[1]!.toLowerCase() : null;
}
