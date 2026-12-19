-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "trackKey" TEXT NOT NULL DEFAULT substr(md5((gen_random_uuid())::text), 1, 16);

-- CreateTable
CREATE TABLE "TrackCheck" (
    "id" TEXT NOT NULL,
    "trackingNo" TEXT NOT NULL,
    "ip" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrackCheck_trackingNo_createdAt_idx" ON "TrackCheck"("trackingNo", "createdAt");

-- CreateIndex
CREATE INDEX "TrackCheck_ip_createdAt_idx" ON "TrackCheck"("ip", "createdAt");
