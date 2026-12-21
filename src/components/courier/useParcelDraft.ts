"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DRAFT_KEEP_MS, isFilled, readDraft, type ParcelDraft, type ParcelFields } from "@/lib/parcelDraft";
import { newSendKey } from "@/lib/sendKey";
import { onPhone, toFile, toKept } from "./phoneDb";

const drop = (parcel: string) => onPhone("drafts", "readwrite", (s) => s.delete(parcel));

/** This parcel's draft; the old ones of any parcel are deleted on the way. */
async function load(parcel: string): Promise<unknown> {
  const all = ((await onPhone("drafts", "readonly", (s) => s.getAll()))?.result ?? []) as ParcelDraft[];
  for (const d of all) if (Date.now() - d.at > DRAFT_KEEP_MS) await drop(d.parcel);
  return all.find((d) => d.parcel === parcel);
}

/** Removes the draft that was sent with this key; one filled in since stays. */
export async function dropDraft(parcel: string, key: string): Promise<void> {
  const d = (await onPhone("drafts", "readonly", (s) => s.get(parcel)))?.result as ParcelDraft | undefined;
  if (d?.key === key) await drop(parcel);
}

/**
 * The fields of a parcel's sheets, kept on the phone as they are filled in, together with the one-time key of the send.
 * `restored`: what is on the screen comes from the phone and was not sent yet.
 */
export function useParcelDraft({ parcel, user, step, cod }: Pick<ParcelDraft, "parcel" | "user" | "step" | "cod">, start: ParcelFields) {
  const [fields, setFields] = useState(start);
  const [restored, setRestored] = useState(false);
  const latest = useRef(fields);
  const key = useRef<string | null>(null);
  const touched = useRef(false);
  const saved = useRef(false);
  /** Writes go one after the other, and one that waits takes the newest fields. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(false);

  useEffect(() => {
    void load(parcel).then((raw) => {
      if (!raw || touched.current) return;
      const d = readDraft(raw, { user, step, cod, now: Date.now() });
      // Another driver's draft stays for them; one of an earlier step is of no use to anyone.
      if (!d) return (raw as ParcelDraft).user === user ? void drop(parcel) : undefined;
      key.current = d.key;
      const { money, proof, failed, hold } = d.fields;
      latest.current = {
        money: money ?? latest.current.money,
        proof: proof ? { ...proof, photo: toFile(proof.photo) } : latest.current.proof,
        failed: failed ? { ...failed, photo: toFile(failed.photo) } : latest.current.failed,
        hold: hold ? { ...hold, photo: toFile(hold.photo) } : latest.current.hold,
      };
      setFields(latest.current);
      setRestored(isFilled(latest.current, start));
    });
    // Read once: the screen starts anew when the parcel's step or amount changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const keep = useCallback(() => {
    touched.current = true;
    if (waiting.current) return;
    waiting.current = true;
    queue.current = queue.current.then(async () => {
      waiting.current = false;
      if (saved.current) return;
      const f = latest.current;
      const [proof, failed, hold] = await Promise.all([toKept(f.proof.photo), toKept(f.failed.photo), toKept(f.hold.photo)]);
      const draft: ParcelDraft = {
        parcel, user, step, cod, key: (key.current ??= newSendKey()), at: Date.now(),
        fields: { money: f.money, proof: { ...f.proof, photo: proof }, failed: { ...f.failed, photo: failed }, hold: { ...f.hold, photo: hold } },
      };
      await onPhone("drafts", "readwrite", (s) => s.put(draft));
    });
  }, [parcel, user, step, cod]);

  /** `quiet`: set by the screen, not by the driver. */
  const change = useCallback((part: Partial<ParcelFields>, quiet?: boolean) => {
    latest.current = { ...latest.current, ...part };
    setFields(latest.current);
    if (!quiet) keep();
  }, [keep]);

  return {
    fields,
    restored,
    change,
    /** The key to send with, kept on the phone before the send leaves. */
    sendKey: () => {
      key.current ??= newSendKey();
      keep();
      return key.current;
    },
    /** The key was used up by an earlier send: the next one gets its own. */
    renewKey: () => {
      key.current = newSendKey();
      keep();
    },
    /** It reached the server: nothing is left to keep. */
    forget: () => {
      saved.current = true;
      queue.current = queue.current.then(() => drop(parcel));
    },
  };
}

/** On a parcel with nothing left to do: removes what the phone may still hold for it. */
export function ForgetDraft({ parcel }: { parcel: string }) {
  useEffect(() => void drop(parcel), [parcel]);
  return null;
}
