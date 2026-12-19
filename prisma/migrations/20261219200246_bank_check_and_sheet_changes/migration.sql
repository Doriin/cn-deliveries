-- CreateEnum
CREATE TYPE "SheetIssue" AS ENUM ('CHANGED', 'REMOVED', 'KEPT');

-- AlterEnum
ALTER TYPE "ChangeKind" ADD VALUE 'SHEET';

-- AlterTable
ALTER TABLE "CodPayment" ADD COLUMN     "confirmedAt" TIMESTAMP(3),
ADD COLUMN     "confirmedById" TEXT;

-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "sheetInput" JSONB,
ADD COLUMN     "sheetIssue" "SheetIssue",
ADD COLUMN     "sheetPending" JSONB;

-- AddForeignKey
ALTER TABLE "CodPayment" ADD CONSTRAINT "CodPayment_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Card and transfer payments recorded before this rule were already settled: they stay paid out as they were.
UPDATE "CodPayment" SET "confirmedAt" = "collectedAt" WHERE "method" IN ('CARD', 'TRANSFER');

-- The office's list of card and transfer payments still to check.
CREATE INDEX "CodPayment_confirmedAt_idx" ON "CodPayment"("confirmedAt");
