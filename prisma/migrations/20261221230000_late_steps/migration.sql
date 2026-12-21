-- CreateEnum
CREATE TYPE "LateDecision" AS ENUM ('DRIVER', 'OFFICE');

-- AlterTable
ALTER TABLE "StatusEvent" ADD COLUMN     "arrivedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "LateStep" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problem" TEXT NOT NULL,
    "seenStatus" "ShipmentStatus" NOT NULL,
    "toStatus" "ShipmentStatus" NOT NULL,
    "reason" TEXT,
    "note" TEXT,
    "newDate" DATE,
    "receivedBy" TEXT,
    "photoPath" TEXT,
    "signaturePath" TEXT,
    "codSeen" INTEGER,
    "codAmount" INTEGER,
    "codMethod" "PaymentMethod",
    "receiptNo" TEXT,
    "madeAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" "LateDecision",
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,

    CONSTRAINT "LateStep_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LateStep_shipmentId_idx" ON "LateStep"("shipmentId");

-- CreateIndex
CREATE INDEX "LateStep_decision_userId_idx" ON "LateStep"("decision", "userId");

-- AddForeignKey
ALTER TABLE "LateStep" ADD CONSTRAINT "LateStep_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LateStep" ADD CONSTRAINT "LateStep_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LateStep" ADD CONSTRAINT "LateStep_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

