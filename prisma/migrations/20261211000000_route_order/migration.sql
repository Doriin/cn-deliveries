-- The order of a courier's stops on one day, moved by the office.
CREATE TABLE "RouteOrder" (
    "courierId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "stops" TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RouteOrder_pkey" PRIMARY KEY ("courierId","day")
);

ALTER TABLE "RouteOrder" ADD CONSTRAINT "RouteOrder_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
