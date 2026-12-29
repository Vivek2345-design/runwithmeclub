-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "bannerUrl" TEXT;

UPDATE "Event" SET "bannerUrl" = '/banners/trail-series-s2e1.webp' WHERE "id" = 'evt_trail_s2e1';
