-- Sign-in cookies carry this number; raising it signs an account out everywhere. Existing rows start at 0,
-- which is also what cookies issued before this change count as, so nobody is signed out by the upgrade.
ALTER TABLE "User" ADD COLUMN "sessionEpoch" INTEGER NOT NULL DEFAULT 0;
