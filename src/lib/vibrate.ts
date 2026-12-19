/** A short buzz on phones that have one: the save went through. */
export function vibrate() {
  try {
    navigator.vibrate?.(30);
  } catch {}
}
