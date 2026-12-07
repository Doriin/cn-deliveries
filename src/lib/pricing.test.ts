import { describe, expect, it } from "vitest";
import { calculateFee, volumeFee } from "./pricing";

const chisinau = { basePrice: 6000, includedKg: 5, extraPerKg: 400 };

describe("calculateFee", () => {
  it("charges base price up to 5 kg", () => {
    expect(calculateFee({ ...chisinau, weightGrams: 0 })).toBe(6000);
    expect(calculateFee({ ...chisinau, weightGrams: 5000 })).toBe(6000);
  });
  it("adds 4 MDL per started kg above 5 kg", () => {
    expect(calculateFee({ ...chisinau, weightGrams: 5001 })).toBe(6400);
    expect(calculateFee({ ...chisinau, weightGrams: 7300 })).toBe(6000 + 3 * 400);
    expect(calculateFee({ ...chisinau, weightGrams: 10000 })).toBe(6000 + 5 * 400);
  });
  it("uses the given base (zone or client override)", () => {
    expect(calculateFee({ basePrice: 9000, includedKg: 5, extraPerKg: 400, weightGrams: 6000 })).toBe(9400);
  });
});

describe("volumeFee", () => {
  const zone = { basePrice: 6000, includedKg: 5, extraPerKg: 400, volumePrice: 5500 };

  it("is the volume price, with extra kg charged as usual", () => {
    expect(volumeFee({ ...zone, deliveryFee: 6000, manual: false, weightGrams: 2000 })).toBe(5500);
    expect(volumeFee({ ...zone, deliveryFee: 6800, manual: false, weightGrams: 7000 })).toBe(6300);
  });
  it("keeps a client's own price when it is already lower", () => {
    expect(volumeFee({ ...zone, deliveryFee: 5000, manual: false, weightGrams: 2000 })).toBe(5000);
  });
  it("takes the same 5 lei off a price typed by hand", () => {
    expect(volumeFee({ ...zone, deliveryFee: 6000, manual: true, weightGrams: 2000 })).toBe(5500);
    expect(volumeFee({ ...zone, deliveryFee: 12000, manual: true, weightGrams: 2000 })).toBe(11500);
    expect(volumeFee({ ...zone, deliveryFee: 300, manual: true, weightGrams: 2000 })).toBe(0);
  });
  it("does not exist in a zone without a volume price", () => {
    expect(volumeFee({ ...zone, volumePrice: null, deliveryFee: 9000, manual: false, weightGrams: 2000 })).toBeNull();
  });
});
