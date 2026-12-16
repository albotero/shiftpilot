-- CreateTable
CREATE TABLE "ExternalShift" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "period" "ShiftPeriod" NOT NULL,
    "anesthesiologist" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalShift_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExternalShift_date_idx" ON "ExternalShift"("date");
