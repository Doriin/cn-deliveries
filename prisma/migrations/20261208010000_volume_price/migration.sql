-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "volumeFee" INTEGER;

-- AlterTable
ALTER TABLE "Zone" ADD COLUMN     "volumePrice" INTEGER;


-- Prices from 151 orders a month, agreed 2026-12-08 (bani). On an empty database the seed sets them.
UPDATE "Zone" SET "volumePrice" = 5500 WHERE "code" = 'CHISINAU';
UPDATE "Zone" SET "volumePrice" = 6500 WHERE "code" = 'SUBURBS';

-- Existing orders, as volumeFee() in src/lib/pricing.ts calculates it.
UPDATE "Shipment" s
SET "volumeFee" = CASE
    WHEN s."feeOverridden" THEN s."deliveryFee"
    ELSE LEAST(s."deliveryFee", z."volumePrice" + CEIL(GREATEST(0, s."weightGrams" - z."includedKg" * 1000) / 1000.0)::int * z."extraPerKg")
END
FROM "Zone" z
WHERE z."id" = s."zoneId" AND z."volumePrice" IS NOT NULL;
