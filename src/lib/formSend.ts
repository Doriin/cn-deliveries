import { createHash } from "node:crypto";
import type { FormState } from "@/components/ActionForm";
import { db } from "./db";
import { str } from "./form";
import { SEND_KEY } from "./sendKey";

/**
 * On a weak signal the server can save a form while its answer gets lost: the person is told it did not work and sends it
 * again. Every try carries the same one-time key, kept in `FormSend` by the transaction that saves the form (`keepSend()` in
 * `shipments.ts`), so a repeat gets the first answer and records nothing.
 */
export type Send = { userId: string; key: string; hash: string };

/** The key a form was sent with and a hash of `fields`: what was typed, without files. Null for a form without a key. */
export function readSend(form: FormData, userId: string, fields: readonly string[]): Send | null {
  const key = str(form, SEND_KEY);
  if (!key || !/^[0-9a-f]{32}$/.test(key)) return null;
  return { userId, key, hash: createHash("sha256").update(JSON.stringify(fields.map((f) => str(form, f)))).digest("hex") };
}

/** The answer to a send that was saved before. Under the same key but with something else in it, the person has to look first. */
const savedBefore = (_ref: string, same: boolean): FormState => (same ? { ok: true } : { error: "alreadySaved" });

/**
 * Runs `save`, unless this send was saved before: then `answer` tells what its first try did, from the id of what it recorded
 * and whether the content is the same. `save` must hand `send` on to the transaction that does the recording.
 */
export async function answerOnce(send: Send | null, save: () => Promise<FormState>, answer: (ref: string, same: boolean) => FormState | Promise<FormState> = savedBefore): Promise<FormState> {
  const before = async () => {
    const first = send && (await db.formSend.findUnique({ where: { userId_key: { userId: send.userId, key: send.key } } }));
    return first ? answer(first.ref, first.hash === send!.hash) : null;
  };
  const first = await before();
  if (first) return first;
  const result = await save();
  // Two tries at once: the later one is refused because of what the earlier one has just saved.
  return (result.error && (await before())) || result;
}
