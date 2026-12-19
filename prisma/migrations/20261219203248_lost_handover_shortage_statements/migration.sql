-- CreateEnum
CREATE TYPE "EntryKind" AS ENUM ('RECEIPT', 'COMPENSATION');

-- AlterEnum
ALTER TYPE "ShipmentStatus" ADD VALUE 'LOST';

-- AlterTable
ALTER TABLE "CashHandover" ADD COLUMN     "expected" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "settledInId" TEXT;

-- CreateTable
CREATE TABLE "ClientEntry" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "kind" "EntryKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" "PayoutMethod",
    "shipmentId" TEXT,
    "note" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversalOfId" TEXT,

    CONSTRAINT "ClientEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Statement" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "invoice" INTEGER NOT NULL DEFAULT 0,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedById" TEXT,
    "paidAt" TIMESTAMP(3),
    "paidById" TEXT,

    CONSTRAINT "Statement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientEntry_reversalOfId_key" ON "ClientEntry"("reversalOfId");

-- CreateIndex
CREATE INDEX "ClientEntry_clientId_createdAt_idx" ON "ClientEntry"("clientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Statement_clientId_month_key" ON "Statement"("clientId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "Statement_year_seq_key" ON "Statement"("year", "seq");

-- AddForeignKey
ALTER TABLE "CashHandover" ADD CONSTRAINT "CashHandover_settledInId_fkey" FOREIGN KEY ("settledInId") REFERENCES "CashHandover"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientEntry" ADD CONSTRAINT "ClientEntry_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientEntry" ADD CONSTRAINT "ClientEntry_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientEntry" ADD CONSTRAINT "ClientEntry_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientEntry" ADD CONSTRAINT "ClientEntry_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "ClientEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Statement" ADD CONSTRAINT "Statement_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Statement" ADD CONSTRAINT "Statement_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Statement" ADD CONSTRAINT "Statement_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Handovers made before counting existed took exactly what the records said.
UPDATE "CashHandover" SET "expected" = "amount";
