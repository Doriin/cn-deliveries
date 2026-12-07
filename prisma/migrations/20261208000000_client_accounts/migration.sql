-- CreateEnum
CREATE TYPE "PayoutMethod" AS ENUM ('CASH', 'TRANSFER');

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "codFeeBps" INTEGER NOT NULL DEFAULT 100;

-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "codFeeBps" INTEGER NOT NULL DEFAULT 100;

-- CreateTable
CREATE TABLE "ClientPayout" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" "PayoutMethod" NOT NULL DEFAULT 'CASH',
    "courierId" TEXT,
    "fromCash" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handoverId" TEXT,
    "reversalOfId" TEXT,

    CONSTRAINT "ClientPayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientPayout_reversalOfId_key" ON "ClientPayout"("reversalOfId");

-- CreateIndex
CREATE INDEX "ClientPayout_clientId_idx" ON "ClientPayout"("clientId");

-- CreateIndex
CREATE INDEX "ClientPayout_courierId_idx" ON "ClientPayout"("courierId");

-- CreateIndex
CREATE INDEX "ClientPayout_handoverId_idx" ON "ClientPayout"("handoverId");

-- AddForeignKey
ALTER TABLE "ClientPayout" ADD CONSTRAINT "ClientPayout_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPayout" ADD CONSTRAINT "ClientPayout_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPayout" ADD CONSTRAINT "ClientPayout_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPayout" ADD CONSTRAINT "ClientPayout_handoverId_fkey" FOREIGN KEY ("handoverId") REFERENCES "CashHandover"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPayout" ADD CONSTRAINT "ClientPayout_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "ClientPayout"("id") ON DELETE CASCADE ON UPDATE CASCADE;

