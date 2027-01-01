-- Strava activity ids no longer fit a 32-bit integer, so importing a current activity failed.
-- Widening keeps every existing value.
ALTER TABLE "Activity" ALTER COLUMN "stravaId" SET DATA TYPE BIGINT;
