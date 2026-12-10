-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "openForm" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "registrationClosesAt" TIMESTAMP(3),
ADD COLUMN     "addonLabel" TEXT,
ADD COLUMN     "addonPriceInr" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "waiver" TEXT,
ADD COLUMN     "mapUrl" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "entryId" TEXT;

-- CreateTable
CREATE TABLE "EventEntry" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "gender" TEXT NOT NULL,
    "emergencyName" TEXT NOT NULL,
    "emergencyPhone" TEXT NOT NULL,
    "addon" BOOLEAN NOT NULL DEFAULT false,
    "addonPaid" BOOLEAN NOT NULL DEFAULT false,
    "waiverAcceptedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventEntry_token_key" ON "EventEntry"("token");

-- CreateIndex
CREATE UNIQUE INDEX "EventEntry_eventId_email_key" ON "EventEntry"("eventId", "email");

-- AddForeignKey
ALTER TABLE "EventEntry" ADD CONSTRAINT "EventEntry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
