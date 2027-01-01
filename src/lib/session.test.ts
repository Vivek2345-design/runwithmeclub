import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";

// Stands in for the browser's cookies and request headers.
const jar = new Map<string, string>();
const requestHeaders = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => ({ get: (name: string) => requestHeaders.get(name) ?? null }),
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
  requestHeaders.clear();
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

describe("signed-in devices", () => {
  it("ends the session on the server at sign out, so a copied cookie stops working", async () => {
    await s.createSession(userId);
    const copy = jar.get("session")!;
    await s.destroySession();
    expect(jar.has("session")).toBe(false);
    jar.set("session", copy);
    expect(await s.getUser()).toBeNull();
    expect(await db.session.count()).toBe(0);
  });
  it("can end one device and leave the others", async () => {
    requestHeaders.set("user-agent", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Safari/604.1");
    await s.createSession(userId);
    const phone = jar.get("session")!;
    requestHeaders.set("user-agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36");
    await s.createSession(userId);
    const laptop = jar.get("session")!;
    const rows = await db.session.findMany({ orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => s.deviceName(r.userAgent))).toEqual(["Safari on iPhone", "Chrome on Windows"]);
    await db.session.delete({ where: { id: rows[0].id } });
    jar.set("session", phone);
    expect(await s.getUser()).toBeNull();
    jar.set("session", laptop);
    expect((await s.getUser())?.sessionId).toBe(rows[1].id);
  });
  it("ends a session that has run out, and one of a suspended account", async () => {
    await s.createSession(userId);
    await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await s.getUser()).toBeNull();
    await s.createSession(userId);
    await db.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } });
    expect(await s.getUser()).toBeNull();
  });
});

describe("between the password and the two-step code", () => {
  it("remembers who is signing in without signing them in", async () => {
    await s.startSecondStep(userId, "/admin");
    expect(await s.pendingSecondStep()).toEqual({ userId, next: "/admin" });
    expect(await s.getUser()).toBeNull();
    // Neither cookie can be passed off as the other.
    jar.set("session", jar.get("two_step")!);
    expect(await s.getUser()).toBeNull();
    await s.createSession(userId);
    jar.set("two_step", jar.get("session")!);
    expect(await s.pendingSecondStep()).toBeNull();
    await s.endSecondStep();
    expect(jar.has("two_step")).toBe(false);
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
    expect(await db.session.count()).toBe(0);
  });
});
