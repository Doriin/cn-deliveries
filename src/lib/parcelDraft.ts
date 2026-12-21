/**
 * What a driver filled in for a parcel and has not reached the server yet, kept on the phone so that a reload or a lost signal
 * does not cost the photo and the signature. Stored by `src/components/courier/useParcelDraft.ts`.
 */

/** `F`: a photo, as a File on the screen and as a KeptFile in the phone's storage. */
export type ParcelFields<F = File> = {
  money: { amount: string; method: string; receiptNo: string };
  proof: { receivedBy: string; photo: F | null; signing: boolean; signature: string | null };
  /** Not delivered for a reason in the driver's own words. */
  failed: { note: string; photo: F | null };
  hold: { reason: string | null; note: string; photo: F | null };
};

/** A photo as bytes: Safari can lose a stored File. */
export type KeptFile = { data: ArrayBuffer; name: string; type: string };

export type ParcelDraft = {
  parcel: string;
  user: string;
  /** The parcel's last step when this was filled in. */
  step: string;
  /** What there was to collect, bani. */
  cod: number;
  /** The one-time key it is sent with (`sendKey.ts`), so that sending it again after a reload is still the same send. */
  key: string;
  at: number;
  fields: Partial<ParcelFields<KeptFile>>;
};

export const DRAFT_KEEP_MS = 3 * 864e5;

/** A stored draft, if it is this driver's, not old, and the parcel is still at the step it was filled in for. */
export function readDraft(raw: unknown, seen: { user: string; step: string; cod: number; now: number }): ParcelDraft | null {
  const d = raw as Partial<ParcelDraft> | null | undefined;
  if (!d || typeof d !== "object" || typeof d.key !== "string" || typeof d.at !== "number" || !d.fields) return null;
  if (d.user !== seen.user || d.step !== seen.step || seen.now - d.at > DRAFT_KEEP_MS) return null;
  const draft = d as ParcelDraft;
  // The office changed the amount meanwhile: it is asked for again.
  return draft.cod === seen.cod ? draft : { ...draft, fields: { ...draft.fields, money: undefined } };
}

/** Whether the driver filled in something of their own, beyond what the screen starts with. */
export function isFilled(f: Partial<ParcelFields<unknown>>, start: ParcelFields<unknown>): boolean {
  return !!(
    f.proof?.photo || f.proof?.signature || (f.proof && f.proof.receivedBy !== start.proof.receivedBy) ||
    f.money?.receiptNo || f.failed?.note || f.failed?.photo || f.hold?.reason || f.hold?.note || f.hold?.photo
  );
}
