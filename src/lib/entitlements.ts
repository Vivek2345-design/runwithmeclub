// What each membership plan unlocks, in one place and checked on the server. Nothing that members can use today is
// behind a plan: these gates are for the paid features still to be built (subscription plan of 31 December 2026).

export const FEATURES = [
  "clubRuns", // weekly coached group runs (the Gurugram Club Pass)
  "trainingLibrary", // every training plan, not only couch to 5K
  "adaptivePlans",
  "advancedAnalytics",
  "racePredictor",
  "calendarSync",
  "premiumShareCards",
  "eventPriority", // early access and member discounts
  "coachPlan", // a plan written for you
  "runFeedback",
  "oneToOne",
  "raceStrategy",
  "coachMessaging",
] as const;
export type Feature = (typeof FEATURES)[number];

const PLUS: readonly Feature[] = ["trainingLibrary", "adaptivePlans", "advancedAnalytics", "racePredictor", "calendarSync", "premiumShareCards", "eventPriority"];
const CLUB: readonly Feature[] = [...PLUS, "clubRuns"];
const COACH: readonly Feature[] = [...CLUB, "coachPlan", "runFeedback", "oneToOne", "raceStrategy", "coachMessaging"];

// MEMBER and ELITE are the plans sold today (they become Club Pass and Coach). Both already promise training plans and
// early race access, so they keep everything Plus has: nobody who has paid gets less.
const TIERS: Record<string, readonly Feature[]> = { FREE: [], PLUS, MEMBER: CLUB, ELITE: COACH };

type Holder = { plan: string; membershipUntil: Date | null };

/** The plan that counts right now. A paid plan with no end date was granted by staff and stays until changed. */
export function activePlan(user: Holder, now = new Date()): string {
  return !user.membershipUntil || user.membershipUntil >= now ? user.plan : "FREE";
}

export function hasFeature(user: Holder, feature: Feature, now = new Date()): boolean {
  return (TIERS[activePlan(user, now)] ?? []).includes(feature);
}
