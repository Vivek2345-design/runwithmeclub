import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";
process.env.APP_URL = "https://runwithme.club";
process.env.RESEND_API_KEY = "re_test_key";

let db: typeof import("./db").db;
let errors: typeof import("./errors");
let mails: { to: string[]; subject: string; text: string }[] = [];

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  errors = await import("./errors");
});
afterAll(async () => db.$disconnect());
beforeEach(async () => {
  vi.restoreAllMocks();
  mails = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    mails.push(JSON.parse(String((init as RequestInit).body)));
    return new Response("{}", { status: 200 });
  });
  await db.errorReport.deleteMany();
  await db.user.deleteMany();
  await db.emailOutbox.deleteMany();
  await db.user.create({ data: { email: "boss@x.com", name: "Boss", role: "ADMIN" } });
});

describe("error reports", () => {
  it("strips addresses, numbers and secrets before saving", () => {
    expect(errors.cleanMessage("No user ravi@example.com with phone +91 98765 43210\n  at secret (file.ts:1)")).toBe("No user [email] with phone [number]");
    expect(errors.cleanMessage("GET https://x.club/reset?token=abc123 failed for cm5x8k2p90000abcd1234xyz")).toBe("GET https://x.club/reset failed for [id]");
  });

  it("counts repeats as one, and emails admins only the first time", async () => {
    await errors.recordError({ source: "server", message: "Timeout after 5000 ms", route: "/events/[slug]" });
    await errors.recordError({ source: "server", message: "Timeout after 7000 ms", route: "/events/[slug]" });
    expect(await db.errorReport.findMany()).toMatchObject([{ count: 2, route: "/events/[slug]", source: "server" }]);
    expect(mails.map((m) => m.to[0])).toEqual(["boss@x.com"]);
    expect(mails[0].text).toContain("https://runwithme.club/admin/system");
  });

  it("reopens a fault that comes back, and never emails about what a browser says", async () => {
    await errors.recordError({ source: "browser", message: "x is undefined", route: "/reset-password/abc" });
    const first = (await errors.openErrors())[0];
    expect(first.route).toBe("/reset-password/[token]");
    await errors.resolveError(first.id);
    expect(await errors.openErrors()).toHaveLength(0);
    await errors.recordError({ source: "browser", message: "x is undefined", route: "/reset-password/def" });
    expect(await errors.openErrors()).toMatchObject([{ id: first.id, count: 2 }]);
    expect(mails).toHaveLength(0);
  });

  it("keeps only so many different browser faults", async () => {
    await db.errorReport.createMany({ data: Array.from({ length: 200 }, (_, i) => ({ fingerprint: `f${i}`, source: "browser", message: `m${i}` })) });
    await errors.recordError({ source: "browser", message: "one too many" });
    expect(await db.errorReport.count()).toBe(200);
    await errors.recordError({ source: "server", message: "ours still counts" });
    expect(await db.errorReport.count()).toBe(201);
  });
});
