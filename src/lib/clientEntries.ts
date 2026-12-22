import type { ClientEntry, Prisma } from "@prisma/client";

/** Cancels a payment received or a compensation: a second row with the opposite amount, dated now, so closed months stay as they are. */
export function reverseEntry(tx: Prisma.TransactionClient, entry: ClientEntry, by: { note: string | null; userId: string | null }) {
  const { id, clientId, kind, amount, method, shipmentId } = entry;
  return tx.clientEntry.create({ data: { clientId, kind, amount: -amount, method, shipmentId, note: by.note, recordedById: by.userId, reversalOfId: id } });
}
