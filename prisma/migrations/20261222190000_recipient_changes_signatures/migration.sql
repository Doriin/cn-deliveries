-- AlterEnum
ALTER TYPE "ChangeKind" ADD VALUE 'RECIPIENT';

-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN "recipientNote" TEXT;

-- AlterTable
ALTER TABLE "ClientPayout" ADD COLUMN "receivedBy" TEXT,
ADD COLUMN "signaturePath" TEXT;
