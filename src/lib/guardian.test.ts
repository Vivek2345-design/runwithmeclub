import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";
process.env.APP_URL = "https://runwithme.club";
process.env.RESEND_API_KEY = "re_test_key";

let db: typeof import("./db").db;
let g: typeof import("./guardian");
let sent: { to: string[]; text: string }[] = [];

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  g = await import("./guardian");
});
afterAll(async () => db.$disconnect());
beforeEach(async () => {
  vi.restoreAllMocks();
  sent = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    sent.push(JSON.parse(String((init as RequestInit).body)));
    return new Response("{}", { status: 200 });
  });
  await db.user.deleteMany();
});

const yearsAgo = (n: number) => new Date(Date.now() - n * 365.25 * 86400000);
const member = (over: object = {}) => db.user.create({ data: { email: "kid@x.com", name: "Kid Rao", dateOfBirth: yearsAgo(16.5), guardianStatus: "PENDING", ...over } });
const linkIn = (text: string) => text.match(/\/guardian\/([A-Za-z0-9_-]+)/)![1];
const ask = (id: string) => g.askGuardian(id, { name: " Asha Rao ", email: "Asha@X.com" });

describe("consent for 16 and 17 year olds", () => {
  it("knows who is a child and who is waiting", () => {
    expect(g.isMinor(yearsAgo(17.5))).toBe(true);
    expect(g.isMinor(yearsAgo(18.5))).toBe(false);
    expect(g.isMinor(null)).toBe(false);
    expect(g.guardianPending({ dateOfBirth: yearsAgo(17), guardianStatus: "PENDING" })).toBe(true);
    expect(g.guardianPending({ dateOfBirth: yearsAgo(18.5), guardianStatus: "PENDING" })).toBe(false); // grown up
    expect(g.guardianPending({ dateOfBirth: yearsAgo(17), guardianStatus: "ASKED" })).toBe(false);
    expect(g.guardianMissing({ dateOfBirth: yearsAgo(17), guardianStatus: null })).toBe(true);
    expect(g.guardianMissing({ dateOfBirth: yearsAgo(17), guardianStatus: "GRANTED" })).toBe(false);
  });

  it("emails a link that opens the account, and records who agreed", async () => {
    const kid = await member();
    expect(await ask(kid.id)).toBe(true);
    expect(sent[0].to).toEqual(["asha@x.com"]);
    const token = linkIn(sent[0].text);
    expect(await db.emailOutbox.count()).toBe(0); // secret links are never stored
    expect((await db.guardianRequest.findFirstOrThrow()).tokenHash).not.toContain(token);
    expect((await g.findGuardianRequest(token))?.user.name).toBe("Kid Rao");
    expect(await g.grantConsent(token, "Asha Rao")).toBe(true);
    expect(await g.grantConsent(token, "Asha Rao")).toBe(false);
    expect(await db.user.findUniqueOrThrow({ where: { id: kid.id } })).toMatchObject({ guardianStatus: "GRANTED", guardianEmail: "asha@x.com" });
    expect(await db.consentRecord.findFirstOrThrow()).toMatchObject({ userId: kid.id, kind: "GUARDIAN", granted: true, source: "guardian", detail: "Asha Rao (asha@x.com)" });
  });

  it("removes the account when the guardian refuses", async () => {
    const kid = await member();
    await ask(kid.id);
    expect(await g.refuseConsent(linkIn(sent[0].text))).toBe(true);
    expect(await db.user.count()).toBe(0);
    expect(await db.guardianRequest.count()).toBe(0);
  });

  it("only the newest link works, and not after it expires", async () => {
    const kid = await member();
    await ask(kid.id);
    await ask(kid.id);
    const [first, second] = sent.map((m) => linkIn(m.text));
    expect(await g.findGuardianRequest(first)).toBeNull();
    await db.guardianRequest.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await g.findGuardianRequest(second)).toBeNull();
    expect(await g.grantConsent(second, "Asha")).toBe(false);
    expect(await g.findGuardianRequest("../../etc")).toBeNull();
  });

  it("asks an earlier member without blocking them, and not an adult or the member's own address", async () => {
    const old = await member({ guardianStatus: null });
    expect(await g.askGuardian(old.id, { name: "Me", email: "KID@x.com" })).toBe(false);
    expect(await ask(old.id)).toBe(true);
    expect((await db.user.findUniqueOrThrow({ where: { id: old.id } })).guardianStatus).toBe("ASKED");
    const adult = await member({ email: "a@x.com", dateOfBirth: yearsAgo(30), guardianStatus: null });
    expect(await ask(adult.id)).toBe(false);
    expect(sent).toHaveLength(1);
  });
});
