/**
 * PUBLISHED takes registrations. CLOSED stays on the website with registration shut. CANCELLED stays on the website,
 * marked as cancelled. DRAFT is hidden from visitors.
 */
export const EVENT_STATUS: Record<string, { label: string; tone: string }> = {
  PUBLISHED: { label: "Published", tone: "badge-good" },
  CLOSED: { label: "Registration closed", tone: "badge-warn" },
  CANCELLED: { label: "Cancelled", tone: "badge-bad" },
  DRAFT: { label: "Draft", tone: "badge-warn" },
};

export const statusBadge = (status: string) => EVENT_STATUS[status] ?? { label: status, tone: "" };

/** Statuses visitors can see. */
export const PUBLIC_STATUSES = ["PUBLISHED", "CLOSED", "CANCELLED"];

/** Going ahead (or gone ahead), whether or not registration is open. */
export const RUNNING_STATUSES = ["PUBLISHED", "CLOSED"];

/** An event stays under "Upcoming" for this long after it starts, then moves to "Past events". */
const ON_THE_DAY_MS = 3 * 60 * 60 * 1000;

export const pastCutoff = (now = Date.now()) => new Date(now - ON_THE_DAY_MS);
export const isPastEvent = (startsAt: Date, now = Date.now()) => startsAt < pastCutoff(now);
