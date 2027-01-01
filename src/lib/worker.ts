// Background work the web server does for itself: queued jobs every half minute, and tidying a few times a day.
import { announceHandlers } from "./announce";
import { pruneAudit } from "./audit";
import { campaignHandlers } from "./campaign";
import { db } from "./db";
import { pruneErrors } from "./errors";
import { pruneJobs, runDueJobs, type Handlers } from "./jobs";
import { stravaHandlers } from "./strava-events";
import { pruneVitals } from "./vitals";

export const handlers: Handlers = { ...announceHandlers, ...campaignHandlers, ...stravaHandlers };

/** Removes what has run out: sessions, consent links and old reports. */
export async function tidy(now = new Date()) {
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.guardianRequest.deleteMany({ where: { expiresAt: { lt: now } } });
  await pruneJobs(now);
  await pruneAudit(now);
  await pruneErrors(now);
  await pruneVitals(now);
}

export function startWorker() {
  let busy = false;
  let tidiedAt = 0;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await runDueJobs(handlers);
      if (Date.now() - tidiedAt > 6 * 60 * 60 * 1000) {
        tidiedAt = Date.now();
        await tidy();
      }
    } catch (e) {
      console.error("[jobs] worker failed", e);
    } finally {
      busy = false;
    }
  }, 30_000).unref();
}
