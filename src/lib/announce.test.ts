import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";
process.env.APP_URL = "https://runwithme.club";
process.env.RESEND_API_KEY = "re_test_key";

let db: typeof import("./db").db;
let announce: typeof import("./announce");
let unsub: typeof import("./unsub");

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  announce = await import("./announce");
  unsub = await import("./unsub");
});
afterAll(async () => db.$disconnect());

let creatorId = "";
let aliceId = "";
const HOUR = 3600000;

async function newEvent(over: Record<string, unknown> = {}) {
  return db.event.create({
    data: { slug: `e-${Math.random().toString(36).slice(2, 8)}`, title: "City 10K", description: "A friendly 10K run.", location: "Park", startsAt: new Date(Date.now() + 48 * HOUR), createdById: creatorId, ...over },
  });
}

/** Captures what would be sent to Resend's batch endpoint. */
function mockResend(status = 200, body = "{}") {
  const calls: { to: string; subject: string; text: string; headers?: Record<string, string> }[][] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    // Resend takes `to` as a list; flatten to one address per email for easier assertions.
    const sent = JSON.parse(String((init as RequestInit).body)) as { to: string[] }[];
    calls.push(sent.map((m) => ({ ...m, to: m.to[0] })) as never);
    return new Response(body, { status });
  });
  return calls;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await db.event.deleteMany();
  await db.user.deleteMany();
  creatorId = (await db.user.create({ data: { email: "admin@x.com", name: "Admin", role: "ADMIN" } })).id;
  aliceId = (await db.user.create({ data: { email: "alice@x.com", name: "Alice Rao" } })).id;
  await db.user.create({ data: { email: "bob@x.com", name: "Bob" } });
  await db.user.create({ data: { email: "carol@x.com", name: "Carol", emailEvents: false } });
  await db.user.create({ data: { email: "dave@x.com", name: "Dave", status: "SUSPENDED" } });
});

describe("announceEvent", () => {
  it("emails active, opted-in members only, never the creator", async () => {
    const calls = mockResend();
    const e = await newEvent();
    const r = await announce.announceEvent(e.id);
    expect(r).toMatchObject({ recipients: 2, sent: 2, failed: 0 });
    const to = calls.flat().map((m) => m.to).sort();
    expect(to).toEqual(["alice@x.com", "bob@x.com"]);
  });

  it("writes a personal email with the event details, a link, and an unsubscribe header", async () => {
    const calls = mockResend();
    const e = await newEvent({ title: "Sunrise 10K" });
    await announce.announceEvent(e.id);
    const m = calls.flat().find((x) => x.to === "alice@x.com")!;
    expect(m.subject).toBe("New event: Sunrise 10K");
    expect(m.text).toContain("Hi Alice");
    expect(m.text).toContain(`https://runwithme.club/events/${e.slug}`);
    expect(m.text).toContain("Unsubscribe");
    expect(m.headers?.["List-Unsubscribe"]).toContain(`/unsubscribe?u=${aliceId}`);
  });

  it("announces only once, even if called twice or concurrently", async () => {
    const calls = mockResend();
    const e = await newEvent();
    const results = await Promise.all([announce.announceEvent(e.id), announce.announceEvent(e.id)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await announce.announceEvent(e.id)).toBeNull();
    expect(calls.flat()).toHaveLength(2);
    expect((await db.event.findUnique({ where: { id: e.id } }))!.notifiedAt).not.toBeNull();
  });

  it("does nothing for drafts, cancelled and past events, and leaves them announceable later", async () => {
    const calls = mockResend();
    for (const over of [{ status: "DRAFT" }, { status: "CANCELLED" }, { startsAt: new Date(Date.now() - HOUR) }]) {
      const e = await newEvent(over);
      expect(await announce.announceEvent(e.id)).toBeNull();
      expect((await db.event.findUnique({ where: { id: e.id } }))!.notifiedAt).toBeNull();
    }
    expect(calls).toHaveLength(0);
    const draft = await newEvent({ status: "DRAFT" });
    await db.event.update({ where: { id: draft.id }, data: { status: "PUBLISHED" } });
    expect(await announce.announceEvent(draft.id)).not.toBeNull(); // publishing a draft announces it
  });

  it("sends in batches of 50", async () => {
    const calls = mockResend();
    await db.user.createMany({ data: Array.from({ length: 120 }, (_, i) => ({ email: `m${i}@x.com`, name: `M ${i}` })) });
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => { fn(); return 0; }) as unknown as typeof setTimeout);
    const e = await newEvent();
    const r = await announce.announceEvent(e.id);
    expect(r!.recipients).toBe(122);
    expect(calls.map((c) => c.length)).toEqual([50, 50, 22]);
  });

  it("reports failures without throwing, and stops when the email quota is exhausted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const calls = mockResend(429, '{"message":"You have reached your daily quota"}');
    await db.user.createMany({ data: Array.from({ length: 60 }, (_, i) => ({ email: `q${i}@x.com`, name: `Q ${i}` })) });
    const e = await newEvent();
    const r = await announce.announceEvent(e.id);
    expect(r).toMatchObject({ sent: 0, failed: 62 });
    expect(calls).toHaveLength(1); // did not keep hammering after the quota error
  });
});

describe("unseenNewEvents (popup)", () => {
  const seenLongAgo = new Date(Date.now() - 30 * 24 * HOUR);

  it("shows announced upcoming events newer than the member's last-seen time", async () => {
    mockResend();
    const e = await newEvent();
    await announce.announceEvent(e.id);
    expect((await announce.unseenNewEvents(aliceId, seenLongAgo)).map((x) => x.id)).toEqual([e.id]);
  });
  it("shows nothing once seen, for the creator's own event, for unannounced events, or past events", async () => {
    mockResend();
    const e = await newEvent();
    await announce.announceEvent(e.id);
    const announced = (await db.event.findUnique({ where: { id: e.id } }))!.notifiedAt!;
    expect(await announce.unseenNewEvents(aliceId, announced)).toHaveLength(0); // already seen
    expect(await announce.unseenNewEvents(creatorId, seenLongAgo)).toHaveLength(0); // own event
    await newEvent(); // never announced
    expect(await announce.unseenNewEvents(aliceId, announced)).toHaveLength(0);
    await db.event.update({ where: { id: e.id }, data: { startsAt: new Date(Date.now() - HOUR) } });
    expect(await announce.unseenNewEvents(aliceId, seenLongAgo)).toHaveLength(0); // now in the past
  });
  it("ignores announcements older than the popup window and limits to 3, newest first", async () => {
    const old = await newEvent({ notifiedAt: new Date(Date.now() - 40 * 24 * HOUR) });
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) ids.push((await newEvent({ notifiedAt: new Date(Date.now() - (i + 1) * HOUR) })).id);
    const got = (await announce.unseenNewEvents(aliceId, new Date(0))).map((x) => x.id);
    expect(got).toEqual(ids.slice(0, 3));
    expect(got).not.toContain(old.id);
  });
});

describe("unsubscribe tokens", () => {
  it("verifies its own tokens and rejects forged or swapped ones", () => {
    const t = unsub.unsubToken("user-1");
    expect(unsub.verifyUnsubToken("user-1", t)).toBe(true);
    expect(unsub.verifyUnsubToken("user-2", t)).toBe(false);
    expect(unsub.verifyUnsubToken("user-1", t.slice(0, -2) + "xx")).toBe(false);
    expect(unsub.verifyUnsubToken("user-1", "")).toBe(false);
  });
});
