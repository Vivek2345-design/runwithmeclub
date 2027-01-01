import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupTestSchema } from "../test/pg";
import { PUBLIC_STATUSES } from "./event-status";

let db: typeof import("./db").db;
let q: typeof import("./queries");

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  q = await import("./queries");
  await db.event.deleteMany(); // the migrations add two drafts of their own
  const add = (slug: string, status: string, hoursFromNow: number, type = "GROUP_RUN") =>
    db.event.create({ data: { slug, title: slug, description: "d", location: "l", status, type, startsAt: new Date(Date.now() + hoursFromNow * 3600_000) } });
  await add("open-next-week", "PUBLISHED", 168);
  await add("closed-tomorrow", "CLOSED", 24);
  await add("cancelled-soon", "CANCELLED", 48);
  await add("hidden-soon", "DRAFT", 24);
  await add("started-an-hour-ago", "PUBLISHED", -1);
  await add("last-week", "PUBLISHED", -168, "RACE");
  await add("closed-yesterday", "CLOSED", -24);
  await add("cancelled-yesterday", "CANCELLED", -25);
  await add("hidden-yesterday", "DRAFT", -26);
});
afterAll(async () => {
  await db.$disconnect();
});

const slugs = (events: { slug: string }[]) => events.map((e) => e.slug);

describe("event lists", () => {
  it("shows everything but drafts as upcoming, soonest first, including one that has only just started", async () => {
    expect(slugs(await q.upcomingEvents(10))).toEqual(["started-an-hour-ago", "closed-tomorrow", "cancelled-soon", "open-next-week"]);
  });
  it("lists past events newest first, without drafts or cancelled ones", async () => {
    expect(slugs(await q.pastEvents(10))).toEqual(["closed-yesterday", "last-week"]);
    expect(slugs(await q.pastEvents(10, { type: "RACE" }))).toEqual(["last-week"]);
    expect(slugs(await q.pastEvents(1))).toEqual(["closed-yesterday"]);
  });
  it("says spots are open only for events still taking sign-ups", async () => {
    const stats = await q.clubStats();
    expect([stats.upcomingEvents, stats.openEvents]).toEqual([2, 1]);
  });
  it("can include cancelled events in the full past list", async () => {
    expect(slugs(await q.pastEvents(10, { statuses: PUBLIC_STATUSES }))).toEqual(["closed-yesterday", "cancelled-yesterday", "last-week"]);
  });
});
