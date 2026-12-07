export type FeeInput = {
  /** zone base price or client override, in bani */
  basePrice: number;
  includedKg: number;
  /** bani per extra kg */
  extraPerKg: number;
  weightGrams: number;
};

/** fee = base + ceil(kg above includedKg) × extraPerKg. All amounts in bani. */
export function calculateFee({ basePrice, includedKg, extraPerKg, weightGrams }: FeeInput): number {
  const extraGrams = Math.max(0, weightGrams - includedKg * 1000);
  const extraKg = Math.ceil(extraGrams / 1000);
  return basePrice + extraKg * extraPerKg;
}

/** From this many orders in a calendar month, a client pays the volume price on all that month's orders in the zones that have one. */
export const VOLUME_ORDERS = 151;

/**
 * An order's fee once its client reaches VOLUME_ORDERS, or null when its zone has no volume price (it then doesn't count
 * towards the number either). Never above the normal fee. `basePrice` is the zone's: a fee typed by hand drops by the same
 * difference.
 */
export function volumeFee({ deliveryFee, manual, volumePrice, ...zone }: FeeInput & { deliveryFee: number; manual: boolean; volumePrice: number | null }): number | null {
  if (volumePrice === null) return null;
  if (manual) return Math.max(0, deliveryFee - Math.max(0, zone.basePrice - volumePrice));
  return Math.min(deliveryFee, calculateFee({ ...zone, basePrice: volumePrice }));
}
