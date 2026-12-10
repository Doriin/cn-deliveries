-- AlterTable
ALTER TABLE "ShopConnection" ADD COLUMN     "shopifyClientId" TEXT,
ADD COLUMN     "shopifyClientSecret" TEXT,
ADD COLUMN     "shopifyRefreshToken" TEXT,
ADD COLUMN     "shopifyState" TEXT,
ADD COLUMN     "shopifyTokenExpiresAt" TIMESTAMP(3);

