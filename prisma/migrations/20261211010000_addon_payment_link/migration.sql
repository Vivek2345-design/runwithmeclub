-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "addonPaymentLink" TEXT;

-- The club's Razorpay Payment Link for the Pagdandi breakfast
UPDATE "Event" SET "addonPaymentLink" = 'https://rzp.io/rzp/2Asd4dUh' WHERE "id" = 'evt_pagdandi_2026';
