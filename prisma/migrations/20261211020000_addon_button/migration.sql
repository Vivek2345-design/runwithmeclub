-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "addonButtonId" TEXT;

-- The Pagdandi breakfast now uses the club's Razorpay Payment Button instead of the payment link
UPDATE "Event" SET "addonButtonId" = 'pl_UAlkrjqTvacHf1', "addonPaymentLink" = NULL WHERE "id" = 'evt_pagdandi_2026';
