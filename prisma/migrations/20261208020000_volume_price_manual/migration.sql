-- Orders with a price typed by hand get the same amount off as the others, as volumeFee() in src/lib/pricing.ts calculates it.
UPDATE "Shipment" s
SET "volumeFee" = GREATEST(0, s."deliveryFee" - GREATEST(0, z."basePrice" - z."volumePrice"))
FROM "Zone" z
WHERE z."id" = s."zoneId" AND z."volumePrice" IS NOT NULL AND s."feeOverridden";
