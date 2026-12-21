/** The form field with the one-time key of a send: every try of the same send carries the same key (see `formSend.ts`). */
export const SEND_KEY = "sendKey";

/** Not `crypto.randomUUID()`: browsers leave it out on addresses without HTTPS. */
export const newSendKey = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
