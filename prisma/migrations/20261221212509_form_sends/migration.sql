-- CreateTable
CREATE TABLE "FormSend" (
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FormSend_pkey" PRIMARY KEY ("userId","key")
);

-- AddForeignKey
ALTER TABLE "FormSend" ADD CONSTRAINT "FormSend_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
