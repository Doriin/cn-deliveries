import type { Role, ShipmentStatus } from "@prisma/client";
import { db } from "./db";

/** What an uploaded file belongs to. A file nothing refers to is closed. */
export type FileOwner =
  | { kind: "document"; adminOnly: boolean }
  | { kind: "receipt"; driverId: string | null }
  /** The signature for cash a driver left with a client. `shown`: the client is active. */
  | { kind: "payout"; clientId: string; shown: boolean; driverId: string | null }
  /**
   * `shown`: the client may see it (proof of a delivery or a return that stands, for an active client).
   * `couriers`: the drivers who may see it: whoever took the photo or signature, and whoever has the parcel now.
   */
  | { kind: "proof"; clientId: string; shown: boolean; couriers: string[] };

/** Steps whose proof the client may see: who got the parcel. */
const SHOWN: ShipmentStatus[] = ["DELIVERED", "RETURNED"];

type Viewer = { id: string; role: Role; clientId: string | null };

export function canOpenFile(user: Viewer, owner: FileOwner | null): boolean {
  if (!owner) return false;
  const office = user.role === "ADMIN" || user.role === "DISPATCHER";
  switch (owner.kind) {
    case "document":
      return user.role === "ADMIN" || (office && !owner.adminOnly);
    case "receipt":
      return office || (user.role === "COURIER" && owner.driverId === user.id);
    case "payout":
      if (user.role === "CLIENT") return owner.shown && !!user.clientId && owner.clientId === user.clientId;
      return office || (user.role === "COURIER" && owner.driverId === user.id);
    case "proof":
      if (user.role === "CLIENT") return owner.shown && !!user.clientId && owner.clientId === user.clientId;
      return office || (user.role === "COURIER" && owner.couriers.includes(user.id));
  }
}

/** Finds what a file belongs to, by its exact stored path: another spelling of the same path finds nothing. */
export async function fileOwner(path: string, user: Viewer): Promise<FileOwner | null> {
  const document = await db.companyDocument.findFirst({ where: { files: { has: path } }, select: { adminOnly: true } });
  if (document) return { kind: "document", adminOnly: document.adminOnly };
  const receipt = await db.refuel.findFirst({ where: { photoPath: path }, select: { driverId: true } });
  if (receipt) return { kind: "receipt", driverId: receipt.driverId };
  const payout = await db.clientPayout.findFirst({ where: { signaturePath: path }, select: { clientId: true, courierId: true, client: { select: { active: true } } } });
  if (payout) return { kind: "payout", clientId: payout.clientId, shown: payout.client.active, driverId: payout.courierId };
  const proof = await db.statusEvent.findFirst({
    where: {
      OR: [{ photoPath: path }, { signaturePath: path }],
      ...(user.role === "CLIENT" && { toStatus: { in: SHOWN }, undoneAt: null, shipment: { clientId: user.clientId ?? "", client: { active: true } } }),
    },
    select: { toStatus: true, undoneAt: true, userId: true, shipment: { select: { clientId: true, courierId: true, client: { select: { active: true } } } } },
  });
  if (!proof) {
    // Proof of a step that waits for the office to decide, or that it did not take over: not the client's to see.
    const late = await db.lateStep.findFirst({ where: { OR: [{ photoPath: path }, { signaturePath: path }] }, select: { userId: true, shipment: { select: { clientId: true } } } });
    return late && { kind: "proof", clientId: late.shipment.clientId, shown: false, couriers: [late.userId] };
  }
  return {
    kind: "proof",
    clientId: proof.shipment.clientId,
    shown: SHOWN.includes(proof.toStatus) && !proof.undoneAt && proof.shipment.client.active,
    couriers: [proof.userId, proof.shipment.courierId].filter((id): id is string => !!id),
  };
}
