import { Prisma } from "@prisma/client";
import { db } from "./db";
import { FINAL_STATUSES } from "./status";
import { deleteFiles } from "./uploads";

/**
 * Personal data is kept 12 months after a parcel closes (the owner's decision under Law 133/2011). Then the names, phones
 * and addresses of recipient and sender, the notes, the copy of the sheet row, who received the parcel and the delivery
 * photo and signature are removed. The parcel stays for the accounts: number, dates, locality, weight, money, history. The same
 * goes for who signed for cash left with a client, 12 months after it was left.
 */
export const KEEP_MONTHS = 12;

/** Parcels closed before this, with nothing done to them since, are cleared. */
export function removalCutoff(now: Date): Date {
  const d = new Date(now);
  d.setMonth(d.getMonth() - KEEP_MONTHS);
  return d;
}

/** Order fields that name or reach a person: emptied on the order, and their values taken out of its change history. */
export const PERSONAL_FIELDS = ["senderName", "senderPhone", "senderAddress", "recipientName", "recipientPhone", "backupPhone", "recipientAddress", "recipientNote", "notes"] as const;

/** A change record (`{ field: [before, after] }`) without the values of personal fields: that they changed, and when, stays. */
export function withoutPersonalValues(data: Prisma.JsonValue): Prisma.JsonValue {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  const out: Prisma.JsonObject = { ...data };
  for (const f of PERSONAL_FIELDS) if (f in out) out[f] = [null, null];
  return out;
}

const BATCH = 200;

/** Clears the parcels that are due, a batch at a time. Run daily by the worker; running it again changes nothing. */
export async function removeOldPersonalData(now = new Date()): Promise<{ parcels: number; files: number }> {
  const cutoff = removalCutoff(now);
  let parcels = 0;
  let files = 0;
  for (;;) {
    const batch = await db.shipment.findMany({
      where: { personalDataRemovedAt: null, status: { in: FINAL_STATUSES }, createdAt: { lt: cutoff }, events: { none: { createdAt: { gte: cutoff } } } },
      select: {
        id: true,
        updatedAt: true,
        events: { select: { photoPath: true, signaturePath: true } },
        lateSteps: { select: { photoPath: true, signaturePath: true } },
        changes: { where: { kind: { in: ["DETAILS", "SHEET", "SHOP", "RECIPIENT"] } }, select: { id: true, data: true } },
      },
      orderBy: { createdAt: "asc" },
      take: BATCH,
    });
    if (!batch.length) break;
    const ids = batch.map((s) => s.id);
    await db.$transaction([
      // updatedAt is the date of the last status (lists, the sheet): clearing is not a change to the parcel.
      ...batch.map((s) =>
        db.shipment.update({
          where: { id: s.id },
          data: {
            senderName: null,
            senderPhone: null,
            senderAddress: null,
            recipientName: "",
            recipientPhone: "",
            backupPhone: null,
            recipientAddress: "",
            recipientNote: null,
            notes: null,
            sheetInput: Prisma.DbNull,
            sheetPending: Prisma.DbNull,
            personalDataRemovedAt: now,
            updatedAt: s.updatedAt,
          },
        }),
      ),
      db.statusEvent.updateMany({ where: { shipmentId: { in: ids } }, data: { receivedBy: null, note: null, photoPath: null, signaturePath: null } }),
      db.lateStep.updateMany({ where: { shipmentId: { in: ids } }, data: { receivedBy: null, note: null, photoPath: null, signaturePath: null } }),
      ...batch.flatMap((s) => s.changes.map((c) => db.shipmentChange.update({ where: { id: c.id }, data: { data: withoutPersonalValues(c.data) as Prisma.InputJsonValue } }))),
    ]);
    // After the database: a file left behind by an error is still closed to everyone, since nothing refers to it.
    const paths = [...new Set(batch.flatMap((s) => [...s.events, ...s.lateSteps].flatMap((e) => [e.photoPath, e.signaturePath])).filter((p): p is string => !!p))];
    try {
      await deleteFiles(paths);
    } catch (e) {
      console.error("[retention] could not delete some proof files", e);
    }
    parcels += batch.length;
    files += paths.length;
  }
  return { parcels, files: files + (await removeOldPayoutSignatures(cutoff)) };
}

/** Clears who took the cash, and their signature. The payment itself stays in the account. Returns how many files went. */
async function removeOldPayoutSignatures(cutoff: Date): Promise<number> {
  const old = await db.clientPayout.findMany({ where: { createdAt: { lt: cutoff }, OR: [{ receivedBy: { not: null } }, { signaturePath: { not: null } }] }, select: { id: true, signaturePath: true } });
  if (!old.length) return 0;
  await db.clientPayout.updateMany({ where: { id: { in: old.map((p) => p.id) } }, data: { receivedBy: null, signaturePath: null } });
  const paths = old.flatMap((p) => p.signaturePath ?? []);
  try {
    await deleteFiles(paths);
  } catch (e) {
    console.error("[retention] could not delete some payout signatures", e);
  }
  return paths.length;
}

/** How long the one-time keys of saved forms are kept: an order kept on a client's device can be sent again weeks later. */
const SEND_DAYS = 90;

/** Records that only serve for a short while: tracking checks and failed sign-ins (a day), keys of saved forms, ended sessions, old sync logs. */
export async function removeOldRecords(now = new Date()): Promise<void> {
  const dayAgo = new Date(now.getTime() - 864e5);
  await db.$transaction([
    db.trackCheck.deleteMany({ where: { createdAt: { lt: dayAgo } } }),
    db.loginFailure.deleteMany({ where: { createdAt: { lt: dayAgo } } }),
    db.formSend.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - SEND_DAYS * 864e5) } } }),
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.sheetSyncLog.deleteMany({ where: { startedAt: { lt: removalCutoff(now) } } }),
  ]);
}
