import type { FormState } from "@/components/ActionForm";
import { recordPayout } from "./clientAccounts";
import { batchTarget, checkSigned, type Batch } from "./courier";
import { db } from "./db";
import { str } from "./form";
import { answerOnce, readSend, savedBefore } from "./formSend";
import { changeStatus } from "./shipments";
import { deleteFiles, saveDataUrl } from "./uploads";

/** What a driver leaves with a client, cash or returned parcels: always with the name and the signature of who took it. */

const isInvalidFile = (e: unknown) => e instanceof Error && e.message === "invalidFile";

function readSigned(form: FormData) {
  const receivedBy = str(form, "receivedBy");
  const signature = form.get("signature");
  return { receivedBy, signature, error: checkSigned({ receivedBy, hasSignature: typeof signature === "string" && signature.startsWith("data:") }) };
}

/** Who signed last for this client, to offer the name again. */
export async function lastReceiver(clientId: string): Promise<string | null> {
  const select = { receivedBy: true, createdAt: true } as const;
  const [cash, back] = await Promise.all([
    db.clientPayout.findFirst({ where: { clientId, receivedBy: { not: null } }, orderBy: { createdAt: "desc" }, select }),
    db.statusEvent.findFirst({ where: { toStatus: "RETURNED", undoneAt: null, receivedBy: { not: null }, shipment: { clientId } }, orderBy: { createdAt: "desc" }, select }),
  ]);
  return (cash && back ? (cash.createdAt > back.createdAt ? cash : back) : cash ?? back)?.receivedBy ?? null;
}

/** A driver gives a client the money collected for them, bani. */
export async function leaveCash(driverId: string, p: { clientId: string; amount: number; expected: number; note: string | null }, form: FormData): Promise<FormState> {
  const send = readSend(form, driverId, ["clientId", "amount", "note", "receivedBy"]);
  return answerOnce<FormState>(send, async () => {
    const { receivedBy, signature, error } = readSigned(form);
    if (error) return { error };
    let signaturePath: string | null = null;
    try {
      signaturePath = await saveDataUrl(signature, "payout-sign");
      const err = await recordPayout({ ...p, method: "CASH", courierId: driverId, userId: driverId, receivedBy, signaturePath, send });
      if (!err) return { ok: true };
      await deleteFiles([signaturePath!]);
      return { error: err };
    } catch (e) {
      if (signaturePath) await deleteFiles([signaturePath]);
      if (isInvalidFile(e)) return { error: "invalidFile" };
      throw e;
    }
  }, savedBefore);
}

/**
 * Several of a driver's parcels in one tap (`BATCHES`): each takes the step its own status asks for; one that changed meanwhile
 * is left alone and reported. Parcels given back to their client need the signature, the same one for all of them.
 */
export async function visitBatch(driverId: string, batch: Batch, ids: string[], form: FormData): Promise<FormState & { changed?: boolean }> {
  const found = await db.shipment.findMany({ where: { id: { in: ids }, courierId: driverId }, select: { id: true, trackingNo: true, status: true } });
  const parcels = found.map((p) => ({ ...p, to: batchTarget(batch, p.status) }));
  const returns = parcels.filter((p) => p.to === "RETURNED");
  const { receivedBy, signature, error } = readSigned(form);
  if (returns.length && error) return { error };

  /** Files not on a step yet. One for each parcel: each is removed when its own parcel is cleared (`retention.ts`). */
  const files = new Map<string, string>();
  try {
    for (const p of returns) files.set(p.id, (await saveDataUrl(signature, `${p.trackingNo}-sign`))!);
    let saved = 0;
    for (const p of parcels) {
      // A return taken along keeps its status.
      if (p.to === p.status) saved += 1;
      if (!p.to || p.to === p.status) continue;
      const signaturePath = files.get(p.id);
      const err = await changeStatus({ shipmentId: p.id, to: p.to, userId: driverId, onlyFrom: [p.status], ...(signaturePath && { receivedBy, signaturePath }) });
      if (err) continue;
      saved += 1;
      files.delete(p.id);
    }
    return { ok: true, changed: saved < ids.length };
  } catch (e) {
    if (isInvalidFile(e)) return { error: "invalidFile" };
    throw e;
  } finally {
    await deleteFiles([...files.values()]);
  }
}
