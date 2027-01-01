import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.RESEND_API_KEY = "re_test_only";

let db: typeof import("./db").db;
let email: typeof import("./email");
let calls: { key: string; to: string }[] = [];
const resend = (...statuses: number[]) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const i = init as RequestInit & { headers: Record<string, string> };
    calls.push({ key: i.headers["Idempotency-Key"], to: JSON.parse(String(i.body)).to[0] });
    return new Response("{}", { status: statuses[Math.min(calls.length - 1, statuses.length - 1)] });
  });
const later = () => new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
const msg = { to: "runner@example.test", subject: "Registered", text: "You are in." };

beforeAll(async () => {
  setupTestSchema();
  db = (await import("./db")).db;
  email = await import("./email");
});
beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  calls = [];
  await db.emailOutbox.deleteMany();
});

describe("outbox", () => {
  it("records a message that went at once", async () => {
    resend(200);
    expect(await email.sendEmail(msg)).toBe(true);
    const row = await db.emailOutbox.findFirstOrThrow();
    expect(row).toMatchObject({ status: "SENT", attempts: 1 });
    expect(await email.drainOutbox(later(), { pauseMs: 0 })).toBe(0);
  });

  it("tries again later with the same key, so the provider cannot send it twice", async () => {
    resend(503, 200);
    expect(await email.sendEmail(msg)).toBe(false);
    let row = await db.emailOutbox.findFirstOrThrow();
    expect(row).toMatchObject({ status: "PENDING", attempts: 1 });
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 25_000);
    expect(await email.drainOutbox(new Date(), { pauseMs: 0 })).toBe(0); // not due yet
    expect(await email.drainOutbox(later(), { pauseMs: 0 })).toBe(1);
    row = await db.emailOutbox.findFirstOrThrow();
    expect(row).toMatchObject({ status: "SENT", attempts: 2 });
    expect(calls.map((c) => c.key)).toEqual([row.id, row.id]);
  });

  it("gives up after the last try, and at once when the message itself is refused", async () => {
    resend(500);
    await email.sendEmail(msg);
    for (let i = 0; i < email.RETRY_MINUTES.length; i++) await email.drainOutbox(later(), { pauseMs: 0 });
    expect(await db.emailOutbox.findFirstOrThrow()).toMatchObject({ status: "DEAD", attempts: email.RETRY_MINUTES.length + 1 });
    expect(await email.drainOutbox(later(), { pauseMs: 0 })).toBe(0);

    await db.emailOutbox.deleteMany();
    calls = [];
    vi.restoreAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    resend(422);
    await email.sendEmail(msg);
    expect(await db.emailOutbox.findFirstOrThrow()).toMatchObject({ status: "DEAD", attempts: 1 });
  });

  it("never stores a message carrying a secret link", async () => {
    resend(200);
    expect(await email.sendSecretEmail({ ...msg, text: "https://example.test/reset-password/secret" })).toBe(true);
    expect(await db.emailOutbox.count()).toBe(0);
  });

  it("lets only one of two workers send a message", async () => {
    resend(503, 200);
    await email.sendEmail(msg);
    const at = later();
    const [a, b] = await Promise.all([email.drainOutbox(at, { pauseMs: 0 }), email.drainOutbox(at, { pauseMs: 0 })]);
    expect(a + b).toBe(1);
    expect(calls).toHaveLength(2);
  });

  it("removes old messages", async () => {
    await db.emailOutbox.create({ data: { ...msg, html: "", status: "SENT", createdAt: new Date(Date.now() - 31 * 86400000) } });
    await db.emailOutbox.create({ data: { ...msg, html: "", status: "DEAD", createdAt: new Date(Date.now() - 31 * 86400000) } });
    await email.pruneOutbox();
    expect((await db.emailOutbox.findMany()).map((r) => r.status)).toEqual(["DEAD"]);
  });
});
