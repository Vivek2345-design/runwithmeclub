// What to do when Strava says something changed. Queued, so a busy or unavailable Strava is tried again.
import { db } from "./db";
import type { Handlers } from "./jobs";
import { StravaError } from "./strava";
import { removeIfDeletedOnStrava, removeIfRevoked, syncSingleActivity } from "./sync";

export const STRAVA_JOB = "strava-event";

export type StravaEvent = {
  object_type: "activity" | "athlete";
  object_id: number;
  aspect_type: "create" | "update" | "delete";
  owner_id: number;
  updates?: Record<string, unknown>;
};

async function handle(ev: StravaEvent) {
  const user = await db.user.findUnique({ where: { stravaId: ev.owner_id } });
  if (!user) return;
  if (ev.object_type === "athlete") {
    if (ev.updates?.authorized === "false") await removeIfRevoked(user);
    return;
  }
  if (ev.aspect_type === "delete") {
    await removeIfDeletedOnStrava(user, ev.object_id);
    return;
  }
  try {
    await syncSingleActivity(user, ev.object_id);
  } catch (e) {
    // Gone, or access withdrawn: trying again will not change that.
    if (e instanceof StravaError && (e.status === 404 || e.revoked)) return;
    throw e;
  }
}

export const stravaHandlers: Handlers = { [STRAVA_JOB]: handle };
