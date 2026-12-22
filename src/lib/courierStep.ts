import type { PaymentMethod, ShipmentStatus } from "@prisma/client";
import { checkCod, courierSteps, validateProof } from "./courier";
import { db } from "./db";
import { date, int, str } from "./form";
import { answerOnce, readSend, type Send } from "./formSend";
import { parseMDL } from "./money";
import { ActionError, keepSend, recordCodAndChangeStatus, run } from "./shipments";
import { STATUSES, wasPickedUp } from "./status";
import type { StepAnswer } from "./unsent";
import { deleteFiles, saveDataUrl, saveImageFile } from "./uploads";

const METHODS: PaymentMethod[] = ["CASH_RECEIPT", "CASH_NO_RECEIPT", "CARD", "TRANSFER"];
const TYPED = ["id", "to", "reason", "note", "newDate", "receivedBy", "codAmount", "codMethod", "receiptNo"] as const;
/** A step this old when it arrives was made without signal: it keeps the time the driver made it. */
const LATE_MS = 60_000;

const statusIn = (form: FormData, name: string) => STATUSES.find((s) => s === str(form, name)) ?? null;

/**
 * One step a driver made on one of their parcels, sent by the phone (`src/components/courier/outbox.ts`). While the driver waits
 * on the screen, a step that does not fit is refused and they look again. One marked `late` was kept on the phone: they have
 * left, so if the parcel changed meanwhile it is kept for the office to decide (LateStep) and nothing is recorded on the parcel.
 */
export async function takeStep(userId: string, form: FormData): Promise<StepAnswer> {
  const send = readSend(form, userId, TYPED);
  return answerOnce<StepAnswer>(send, () => saveStep(userId, form, send), async (ref, same) => {
    if (!same) return { error: "alreadySaved" };
    return saved(!!(await db.lateStep.findUnique({ where: { id: ref }, select: { id: true } })));
  });
}

const saved = (held: boolean): StepAnswer => ({ ok: true, held, at: Date.now() });

async function saveStep(userId: string, form: FormData, send: Send | null): Promise<StepAnswer> {
  const to = statusIn(form, "to");
  const seen = statusIn(form, "seen");
  if (!to) return { error: "invalidTransition" };
  const s = await db.shipment.findUnique({ where: { id: str(form, "id") ?? "" }, include: { codPayments: { select: { amount: true } }, events: { select: { toStatus: true, undoneAt: true } } } });
  if (!s) return { error: "notFound" };

  const late = str(form, "late") === "1";
  const ago = Math.max(0, int(form, "ago", 0));
  const madeAt = ago >= LATE_MS ? new Date(Date.now() - ago) : null;
  const photo = form.get("photo");
  const signature = form.get("signature");
  const receivedBy = str(form, "receivedBy");
  const steps = courierSteps(s.status, to, wasPickedUp(s.events));

  // COD is collected together with the delivery, exactly the amount the driver saw on the screen.
  const due = to === "DELIVERED" ? Math.max(0, s.codAmount - s.codPayments.reduce((a, p) => a + p.amount, 0)) : 0;
  const codSeen = to === "DELIVERED" ? int(form, "codSeen", NaN) : NaN;
  const amount = to === "DELIVERED" ? parseMDL(str(form, "codAmount") ?? "") : null;
  const method = METHODS.find((m) => m === str(form, "codMethod")) ?? null;

  let problem =
    s.courierId !== userId ? "notYourParcel"
    : late && seen !== s.status ? "statusChanged"
    : !steps ? "invalidTransition"
    : validateProof({ to, receivedBy, hasPhoto: !!photo && typeof photo !== "string" && photo.size > 0, hasSignature: typeof signature === "string" && signature.startsWith("data:") })
      ?? (to === "DELIVERED" ? checkCod({ due, seen: codSeen, amount: due > 0 ? amount : null }) ?? (due > 0 && !method ? "methodRequired" : null) : null);
  if (problem && !late) return { error: problem };

  const files: string[] = [];
  /** Nothing refers to the files of a step that was not saved. */
  const dropFiles = () => deleteFiles(files);
  const keep = async (save: Promise<string | null>) => {
    try {
      const path = await save;
      if (path) files.push(path);
      return path;
    } catch (e) {
      if (!(e instanceof Error && e.message === "invalidFile")) throw e;
      problem ??= "invalidFile";
      return null;
    }
  };
  const photoPath = await keep(saveImageFile(photo, s.trackingNo));
  const signaturePath = await keep(saveDataUrl(signature, `${s.trackingNo}-sign`));
  const what = { reason: str(form, "reason"), note: str(form, "note"), newDate: date(form, "newDate"), receivedBy, photoPath, signaturePath };

  try {
    if (!problem) {
      problem = await recordCodAndChangeStatus(
        due > 0 ? { shipmentId: s.id, amount: amount!, method: method!, receiptNo: str(form, "receiptNo"), courierId: userId, userId } : null,
        { shipmentId: s.id, via: steps!.length > 1 ? steps![0] : undefined, to, userId, madeAt, onlyFrom: [s.status], ...what },
        send,
      );
      if (!problem) return saved(false);
    }
    if (late && problem !== "alreadySaved") {
      const why = problem;
      problem = await run(async (tx) => {
        const step = await tx.lateStep.create({
          data: {
            shipmentId: s.id, userId, problem: why, seenStatus: seen ?? s.status, toStatus: to, ...what,
            codSeen: Number.isNaN(codSeen) ? null : codSeen, codAmount: amount, codMethod: amount ? method : null, receiptNo: amount ? str(form, "receiptNo") : null,
            madeAt: madeAt ?? new Date(),
          },
        });
        await keepSend(tx, send, step.id);
      });
      if (!problem) return saved(true);
    }
  } catch (e) {
    // The phone sends it again.
    await dropFiles();
    throw e;
  }
  await dropFiles();
  return { error: problem };
}
