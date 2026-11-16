import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";
process.env.APP_URL = "https://runwithme.club";
process.env.RESEND_API_KEY = "re_test_key";

let db: typeof import("./db").db;
let c: typeof import("./campaign");

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  c = await import("./campaign");
});
afterAll(async () => db.$disconnect());

let staffId = "";
let groupA = "";
let groupB = "";
let eventId = "";

function mockResend(status = 200) {
  const sent: { to: string; subject: string; text: string; html: string; headers?: Record<string, string> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
    for (const m of JSON.parse(String((init as RequestInit).body)) as { to: string[] }[]) sent.push({ ...m, to: m.to[0] } as never);
    return new Response("{}", { status });
  });
  return sent;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await db.emailCampaign.deleteMany();
  await db.registration.deleteMany();
  await db.event.deleteMany();
  await db.user.deleteMany();
  await db.group.deleteMany();
  groupA = (await db.group.create({ data: { name: "Easy Movers" } })).id;
  groupB = (await db.group.create({ data: { name: "Fast Pack" } })).id;
  staffId = (await db.user.create({ data: { email: "coach@x.com", name: "Coach", role: "COACH", groupId: groupA } })).id;
  await db.user.create({ data: { email: "a1@x.com", name: "Asha One", groupId: groupA } });
  await db.user.create({ data: { email: "a2@x.com", name: "Arun Two", groupId: groupA, emailEvents: false } }); // opted out
  await db.user.create({ data: { email: "b1@x.com", name: "Bala One", groupId: groupB } });
  await db.user.create({ data: { email: "n1@x.com", name: "No Group" } });
  await db.user.create({ data: { email: "s1@x.com", name: "Suspended", status: "SUSPENDED", groupId: groupA } });
  const going = await db.user.findMany({ where: { email: { in: ["a1@x.com", "b1@x.com", "a2@x.com"] } } });
  eventId = (await db.event.create({ data: { slug: "ev", title: "10K Race", description: "d".repeat(10), location: "Park", startsAt: new Date(Date.now() + 86400000) } })).id;
  for (const u of going) await db.registration.create({ data: { eventId, userId: u.id, status: "GOING" } });
  await db.registration.create({ data: { eventId, userId: (await db.user.findUniqueOrThrow({ where: { email: "n1@x.com" } })).id, status: "WAITLIST" } });
});

const emails = async (key: string) => (await c.resolveAudience(key, staffId))?.recipients.map((r) => r.email).sort();

describe("resolveAudience", () => {
  it("'all' = active members who haven't unsubscribed (staff included)", async () => {
    expect(await emails("all")).toEqual(["a1@x.com", "b1@x.com", "coach@x.com", "n1@x.com"]);
  });
  it("'me' is only the sender, even if they unsubscribed", async () => {
    await db.user.update({ where: { id: staffId }, data: { emailEvents: false } });
    expect(await emails("me")).toEqual(["coach@x.com"]);
  });
  it("a group reaches only its opted-in active members", async () => {
    expect(await emails(`group:${groupA}`)).toEqual(["a1@x.com", "coach@x.com"]);
    expect(await emails(`group:${groupB}`)).toEqual(["b1@x.com"]);
  });
  it("an event audience is only people going (not waitlisted, not opted out)", async () => {
    expect(await emails(`event:${eventId}`)).toEqual(["a1@x.com", "b1@x.com"]);
  });
  it("rejects unknown audiences", async () => {
    for (const k of ["", "everyone", "group:nope", "event:nope", "group:", "user:1"]) expect(await c.resolveAudience(k, staffId)).toBeNull();
  });
});

describe("audienceOptions", () => {
  it("lists test, all, event (when given) and groups with matching counts", async () => {
    const opts = await c.audienceOptions({ eventId });
    expect(opts.map((o) => [o.value, o.count])).toEqual([["me", 1], ["all", 4], [`event:${eventId}`, 2], [`group:${groupA}`, 2], [`group:${groupB}`, 1]]);
    expect((await c.audienceOptions()).some((o) => o.value.startsWith("event:"))).toBe(false);
  });
  it("counts always equal who would actually receive the email", async () => {
    for (const o of await c.audienceOptions({ eventId })) expect((await c.resolveAudience(o.value, staffId))!.recipients.length).toBe(o.count);
  });
});

describe("sendCampaign", () => {
  it("emails each recipient personally, with unsubscribe, and records the result", async () => {
    const sent = mockResend();
    const r = await c.sendCampaign({ staffId, kind: "GROUP", refId: groupA, audience: `group:${groupA}`, subject: "Saturday route change", body: "We start at Gate 2 this week.", cta: { label: "See events", url: "https://runwithme.club/events" } });
    expect(r).toMatchObject({ recipients: 2, sent: 2, failed: 0 });
    const m = sent.find((x) => x.to === "a1@x.com")!;
    expect(m.subject).toBe("Saturday route change");
    expect(m.text).toContain("Hi Asha,");
    expect(m.text).toContain("We start at Gate 2 this week.");
    expect(m.text).toContain("Unsubscribe");
    expect(m.headers?.["List-Unsubscribe"]).toContain("/unsubscribe?u=");
    const row = await db.emailCampaign.findFirstOrThrow();
    expect(row).toMatchObject({ kind: "GROUP", audience: "Group: Easy Movers", recipients: 2, sent: 2, failed: 0, createdById: staffId });
  });
  it("escapes HTML in the message so it can't inject markup, and strips newlines from the subject", async () => {
    const sent = mockResend();
    await c.sendCampaign({ staffId, kind: "CUSTOM", audience: "me", subject: "Hello\nBcc: evil@x.com", body: "<script>alert(1)</script> & <b>bold</b>" });
    expect(sent[0].subject).toBe("Hello Bcc: evil@x.com");
    expect(sent[0].html).not.toContain("<script>");
    expect(sent[0].html).toContain("&lt;script&gt;");
  });
  it("sends nothing and records nothing for an empty or unknown audience", async () => {
    const sent = mockResend();
    await db.user.updateMany({ where: { groupId: groupB }, data: { emailEvents: false } });
    expect(await c.sendCampaign({ staffId, kind: "GROUP", audience: `group:${groupB}`, subject: "x", body: "y" })).toBeNull();
    expect(await c.sendCampaign({ staffId, kind: "CUSTOM", audience: "bogus", subject: "x", body: "y" })).toBeNull();
    expect(sent).toHaveLength(0);
    expect(await db.emailCampaign.count()).toBe(0);
  });
  it("records failures when the provider rejects the batch", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockResend(422);
    const r = await c.sendCampaign({ staffId, kind: "CUSTOM", audience: "all", subject: "x", body: "y" });
    expect(r).toMatchObject({ recipients: 4, sent: 0, failed: 4 });
    expect((await db.emailCampaign.findFirstOrThrow()).failed).toBe(4);
  });
});

describe("isRecentDuplicate", () => {
  it("flags the same subject and audience from the same person within the window only", async () => {
    mockResend();
    await c.sendCampaign({ staffId, kind: "CUSTOM", audience: "all", subject: "Same", body: "y" });
    expect(await c.isRecentDuplicate(staffId, "Same", "All members")).toBe(true);
    expect(await c.isRecentDuplicate(staffId, "Different", "All members")).toBe(false);
    expect(await c.isRecentDuplicate(staffId, "Same", "Group: Easy Movers")).toBe(false);
    expect(await c.isRecentDuplicate(staffId, "Same", "All members", Date.now() + 10 * 60 * 1000)).toBe(false);
  });
});
