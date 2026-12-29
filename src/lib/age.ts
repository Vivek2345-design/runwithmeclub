import { ageOn } from "./member-fields";
import { dayKey } from "./metrics";

/** Why this person can't enter, or null. Age is counted on the day of the event (IST). */
export function ageProblem(dob: Date | null | undefined, e: { minAge: number | null; startsAt: Date }): "no_dob" | "underage" | null {
  if (!e.minAge) return null;
  if (!dob) return "no_dob";
  return ageOn(dob, new Date(`${dayKey(e.startsAt)}T00:00:00Z`)) < e.minAge ? "underage" : null;
}
