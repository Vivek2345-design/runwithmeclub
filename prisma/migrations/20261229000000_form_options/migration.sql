-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "askDob" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "askEmergency" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "binaryGender" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "addonRequired" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "categoryLabel" TEXT;

-- AlterTable
ALTER TABLE "EventEntry" ADD COLUMN     "dateOfBirth" TIMESTAMP(3);
