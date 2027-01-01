import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { PUBLIC_STATUSES, RUNNING_STATUSES, pastCutoff } from "./event-status";
import { fitnessSeries, formStatus, personalRecords, weeklyVolume } from "./metrics";
import { remember } from "./remember";

export const RUN_TYPES = ["Run", "TrailRun", "VirtualRun"];
const IST_MS = 330 * 60 * 1000;

/** [start, end) of an IST calendar month, as UTC instants. month is 0-11. */
export function monthRangeIST(year: number, month: number) {
  return { start: new Date(Date.UTC(year, month, 1) - IST_MS), end: new Date(Date.UTC(year, month + 1, 1) - IST_MS) };
}

export function nowIST() {
  const d = new Date(Date.now() + IST_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() };
}

export function currentMonthRange() {
  const { year, month } = nowIST();
  return { year, month, ...monthRangeIST(year, month) };
}

export type Metric = "DISTANCE" | "ELEVATION" | "ACTIVITIES" | "TIME";

const round = (n: number) => Math.round(n * 10) / 10;

/** Every active member with a run in the range, best first. */
async function standings(range: { start: Date; end: Date }, metric: Metric) {
  const rows = await db.activity.groupBy({
    by: ["userId"],
    where: { startDate: { gte: range.start, lt: range.end }, sportType: { in: RUN_TYPES }, user: { status: "ACTIVE" } },
    _sum: { distance: true, elevationGain: true, movingTime: true },
    _count: { _all: true },
  });
  const score = (r: (typeof rows)[number]) =>
    metric === "DISTANCE" ? (r._sum.distance ?? 0) / 1000
    : metric === "ELEVATION" ? (r._sum.elevationGain ?? 0)
    : metric === "TIME" ? (r._sum.movingTime ?? 0) / 3600
    : r._count._all;
  return rows.map((r) => ({ userId: r.userId, value: score(r), km: (r._sum.distance ?? 0) / 1000, runs: r._count._all })).sort((a, b) => b.value - a.value);
}

/** What stands in for the name of a member who has chosen not to be on public lists. */
export const PRIVATE_NAME = "Private runner";

type Seen = { showHidden?: boolean; viewerId?: string };

/** Adds names and ranks to the rows that will be shown. Staff (`showHidden`) and the member themself still see a hidden name. */
async function named(rows: Awaited<ReturnType<typeof standings>>, { showHidden = false, viewerId }: Seen = {}) {
  const users = await db.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, name: true, showOnBoards: true } });
  const byId = new Map(users.map((u) => [u.id, u]));
  return rows.map((r, i) => {
    const u = byId.get(r.userId);
    const hidden = Boolean(u && !u.showOnBoards && !showHidden && r.userId !== viewerId);
    return { rank: i + 1, userId: r.userId, name: hidden ? PRIVATE_NAME : (u?.name ?? "Member"), hidden, value: round(r.value), km: round(r.km), runs: r.runs };
  });
}

export async function leaderboard(range: { start: Date; end: Date }, metric: Metric = "DISTANCE", limit = 10, seen: Seen = {}) {
  return named((await standings(range, metric)).slice(0, limit), seen);
}

/** A challenge's figures count everyone taking part, not only the names on screen. */
export async function challengeStandings(range: { start: Date; end: Date }, metric: Metric, userId: string, shown = 50) {
  const all = await standings(range, metric);
  const at = all.findIndex((r) => r.userId === userId);
  return {
    top: await named(all.slice(0, shown), { viewerId: userId }),
    participants: all.length,
    total: round(all.reduce((sum, r) => sum + r.value, 0)),
    mine: at < 0 ? null : { rank: at + 1, value: round(all[at].value) },
  };
}

// The public home and about pages show these. They add up every run ever logged, so they are worked out once a minute.
export const clubStats = remember(60_000, async () => {
  const { start, end } = currentMonthRange();
  const [members, month, allTime, upcoming, open] = await Promise.all([
    db.user.count({ where: { status: "ACTIVE" } }),
    db.activity.aggregate({ where: { startDate: { gte: start, lt: end }, sportType: { in: RUN_TYPES }, user: { status: "ACTIVE" } }, _sum: { distance: true }, _count: { _all: true } }),
    db.activity.aggregate({ where: { sportType: { in: RUN_TYPES } }, _sum: { distance: true } }),
    db.event.count({ where: { status: { in: RUNNING_STATUSES }, startsAt: { gte: new Date() } } }),
    db.event.count({ where: { status: "PUBLISHED", startsAt: { gte: new Date() } } }),
  ]);
  return {
    members,
    kmThisMonth: Math.round((month._sum.distance ?? 0) / 1000),
    runsThisMonth: month._count._all,
    kmAllTime: Math.round((allTime._sum.distance ?? 0) / 1000),
    upcomingEvents: upcoming,
    openEvents: open, // still taking sign-ups
  };
});

/** What an event card shows besides the event itself. */
const withGoing = { _count: { select: { registrations: { where: { status: "GOING" } } } } } satisfies Prisma.EventInclude;

export async function upcomingEvents(limit = 6, type?: string) {
  return db.event.findMany({
    where: { status: { in: PUBLIC_STATUSES }, startsAt: { gte: pastCutoff() }, ...(type ? { type } : {}) },
    orderBy: { startsAt: "asc" },
    take: limit,
    include: withGoing,
  });
}

/** Events that have happened, newest first. Cancelled ones are left out unless the caller asks for them. */
export async function pastEvents(limit: number, { type, statuses = RUNNING_STATUSES }: { type?: string; statuses?: string[] } = {}) {
  return db.event.findMany({
    where: { status: { in: statuses }, startsAt: { lt: pastCutoff() }, ...(type ? { type } : {}) },
    orderBy: { startsAt: "desc" },
    take: limit,
    include: withGoing,
  });
}

/** Everything the athlete dashboard needs. */
export async function athleteOverview(userId: string) {
  // All of them are needed for fitness and records, so only the columns those use are read.
  const activities = await db.activity.findMany({
    where: { userId },
    orderBy: { startDate: "desc" },
    select: { id: true, name: true, sportType: true, source: true, startDate: true, distance: true, movingTime: true, elevationGain: true, load: true },
  });
  const series = fitnessSeries(activities);
  const today = series[series.length - 1];
  const weeks = weeklyVolume(activities, 12);
  return {
    activities,
    recent: activities.slice(0, 6),
    series: series.slice(-120),
    today,
    form: today ? formStatus(today.tsb) : null,
    weeks,
    thisWeek: weeks[weeks.length - 1],
    records: personalRecords(activities),
  };
}

export async function monthDistanceKm(userId: string, year: number, month: number) {
  const { start, end } = monthRangeIST(year, month);
  const r = await db.activity.aggregate({ where: { userId, startDate: { gte: start, lt: end }, sportType: { in: RUN_TYPES } }, _sum: { distance: true } });
  return (r._sum.distance ?? 0) / 1000;
}

export async function yearDistanceKm(userId: string, year: number) {
  const start = new Date(Date.UTC(year, 0, 1) - IST_MS);
  const end = new Date(Date.UTC(year + 1, 0, 1) - IST_MS);
  const r = await db.activity.aggregate({ where: { userId, startDate: { gte: start, lt: end }, sportType: { in: RUN_TYPES } }, _sum: { distance: true } });
  return (r._sum.distance ?? 0) / 1000;
}
