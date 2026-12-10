import type { Client } from "@prisma/client";
import { db } from "./db";
import { zoneName } from "./zones";
import type { OrderFormData } from "@/app/portal/OrderForm";

/** What the client's order form needs: the places we deliver to and this client's own prices. */
export async function loadOrderFormData(client: Client, locale: string): Promise<Omit<OrderFormData, "initial">> {
  const [zones, localities] = await Promise.all([
    db.zone.findMany({ include: { clientPrices: { where: { clientId: client.id } } } }),
    db.locality.findMany({ orderBy: { name: "asc" } }),
  ]);
  return {
    address: client.address,
    zones: zones.map((z) => ({ id: z.id, name: zoneName(z, locale), price: z.clientPrices[0]?.price ?? z.basePrice, includedKg: z.includedKg, extraPerKg: z.extraPerKg })),
    localities: localities.map((l) => ({ name: l.name, key: l.key, zoneId: l.zoneId })),
  };
}
