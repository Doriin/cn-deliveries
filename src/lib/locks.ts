import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/** Makes changes to one order wait for each other (a client editing it while the courier picks it up). */
export async function lockShipment(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "Shipment" WHERE id = ${id} FOR NO KEY UPDATE`;
}

/** Makes money changes for one courier wait for each other, so cash is never counted twice. */
export async function lockCourier(tx: Tx, courierId: string) {
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${courierId} FOR NO KEY UPDATE`;
}
