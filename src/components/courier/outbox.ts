"use client";

import { useSyncExternalStore } from "react";
import { reachable } from "@/components/useLiveRefresh";
import { createOutbox, EMPTY, type Answer, type Outcome } from "@/lib/outbox";
import { SEND_KEY } from "@/lib/sendKey";
import type { UnsentStep } from "@/lib/unsent";
import { onPhone, toFile } from "./phoneDb";

/** A photo on a weak line takes long; past this the send is given up and tried again later. */
const SEND_MS = 90_000;

async function post(step: UnsentStep, late: boolean): Promise<Answer> {
  const form = new FormData();
  for (const [k, v] of Object.entries(step.fields)) form.set(k, v);
  form.set("id", step.parcel);
  form.set("to", step.to);
  form.set("seen", step.seen);
  form.set("user", step.user);
  form.set("ago", String(Math.max(0, Date.now() - step.madeAt)));
  form.set(SEND_KEY, step.key);
  if (late) form.set("late", "1");
  const photo = toFile(step.photo);
  if (photo) form.set("photo", photo);
  try {
    const r = await fetch("/api/courier/step", { method: "POST", body: form, redirect: "manual", signal: AbortSignal.timeout(SEND_MS) });
    // Without a session the server sends to the sign-in page, or refuses the photo.
    if (r.type === "opaqueredirect" || [401, 403, 413].includes(r.status)) return "signedOut";
    return r.ok ? await r.json() : "busy";
  } catch {
    return "none";
  }
}

export const outbox = createOutbox({
  disk: {
    all: async () => ((await onPhone("steps", "readonly", (s) => s.getAll()))?.result ?? []) as UnsentStep[],
    put: async (step) => {
      // So a phone short of space does not clear it before it is sent.
      if (step.state === "unsent") navigator.storage?.persist?.().catch(() => {});
      return !!(await onPhone("steps", "readwrite", (s) => s.put(step)));
    },
    drop: async (key) => void (await onPhone("steps", "readwrite", (s) => s.delete(key))),
  },
  post,
  online: () => navigator.onLine,
  reachable,
  now: () => Date.now(),
  patience: 8000,
});

/** A step that is not kept on the phone: it needs signal, and one that got no answer is sent again by the driver. */
export async function sendNow(step: UnsentStep): Promise<Outcome> {
  const a = await post(step, false);
  if (a === "signedOut") return { kind: "signedOut" };
  if (typeof a !== "object") return { kind: "refused", error: "saveFailed" };
  return a.ok ? { kind: a.held ? "held" : "saved" } : { kind: "refused", error: a.error };
}

export const useOutbox = () => useSyncExternalStore(outbox.subscribe, outbox.state, () => EMPTY);
