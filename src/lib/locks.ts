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

/** Makes money changes in one client's account wait for each other, so a balance is never paid twice. False when the client is gone. */
export async function lockClient(tx: Tx, clientId: string): Promise<boolean> {
  return (await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Client" WHERE id = ${clientId} FOR NO KEY UPDATE`).length > 0;
}
