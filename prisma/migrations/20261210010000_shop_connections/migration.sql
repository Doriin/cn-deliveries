-- CreateEnum
CREATE TYPE "ShopPlatform" AS ENUM ('WOOCOMMERCE', 'PRESTASHOP', 'OPENCART', 'SHOPIFY', 'CUSTOM');

-- AlterEnum
ALTER TYPE "ShipmentSource" ADD VALUE 'SHOP';

-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "connectionId" TEXT,
ADD COLUMN     "externalNumber" TEXT,
ADD COLUMN     "externalRef" TEXT,
ADD COLUMN     "shopFulfillment" TEXT,
ADD COLUMN     "shopNeedsPush" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "shopPushAfter" TIMESTAMP(3),
ADD COLUMN     "shopPushTries" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ShopConnection" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "platform" "ShopPlatform",
    "keyHash" TEXT,
    "keyHint" TEXT,
    "shopUrl" TEXT,
    "webhookUrl" TEXT,
    "webhookSecret" TEXT NOT NULL,
    "pluginVersion" TEXT,
    "shopifyDomain" TEXT,
    "shopifyToken" TEXT,
    "shopifyScopes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastPushAt" TIMESTAMP(3),
    "lastPushError" TEXT,

    CONSTRAINT "ShopConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopConnection_keyHash_key" ON "ShopConnection"("keyHash");

-- CreateIndex
CREATE UNIQUE INDEX "ShopConnection_shopifyDomain_key" ON "ShopConnection"("shopifyDomain");

-- CreateIndex
CREATE INDEX "ShopConnection_clientId_idx" ON "ShopConnection"("clientId");

-- CreateIndex
CREATE INDEX "Shipment_shopNeedsPush_idx" ON "Shipment"("shopNeedsPush");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_connectionId_externalRef_key" ON "Shipment"("connectionId", "externalRef");

-- AddForeignKey
ALTER TABLE "ShopConnection" ADD CONSTRAINT "ShopConnection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ShopConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

