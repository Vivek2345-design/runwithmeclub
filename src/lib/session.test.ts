import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";

// Stands in for the browser's cookies.
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

let db: typeof import("./db").db;
let s: typeof import("./session");
let reset: typeof import("./reset");
let userId = "";

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  s = await import("./session");
  reset = await import("./reset");
});
afterAll(async () => db.$disconnect());
beforeEach(async () => {
  jar.clear();
  await db.user.deleteMany();
  userId = (await db.user.create({ data: { email: "s@x.com", name: "S", passwordHash: "old" } })).id;
});

describe("sessions", () => {
  it("end everywhere once the account's session number moves on", async () => {
    await s.createSession(userId);
    expect((await s.getUser())?.id).toBe(userId);
    await db.user.update({ where: { id: userId }, data: { sessionEpoch: { increment: 1 } } });
    expect(await s.getUser()).toBeNull();
    await s.createSession(userId);
    expect((await s.getUser())?.id).toBe(userId);
  });
  it("still accept a cookie issued before sessions were numbered", async () => {
    const old = await new SignJWT({ uid: userId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.SESSION_SECRET));
    jar.set("session", old);
    expect((await s.getUser())?.id).toBe(userId);
  });
});

describe("using a password reset link", () => {
  it("works once, even when two requests arrive together, and signs out other devices", async () => {
    await s.createSession(userId);
    const raw = await reset.createResetToken(userId);
    const results = await Promise.all([reset.consumeResetToken(raw, "new-a"), reset.consumeResetToken(raw, "new-b")]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await reset.consumeResetToken(raw, "again")).toBe(false);
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).passwordHash).toBe(results[0] ? "new-a" : "new-b");
    expect(await s.getUser()).toBeNull();
  });
});
