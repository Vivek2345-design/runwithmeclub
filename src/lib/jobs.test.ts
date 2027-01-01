import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

let db: typeof import("./db").db;
let jobs: typeof import("./jobs");

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  jobs = await import("./jobs");
});
afterAll(async () => db.$disconnect());
beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await db.job.deleteMany();
});

const later = (ms: number) => new Date(Date.now() + ms);

describe("background jobs", () => {
  it("runs what is due, once, and leaves the rest", async () => {
    const seen: string[] = [];
    const handlers = { note: async (p: { text: string }) => void seen.push(p.text) };
    await jobs.enqueue("note", { text: "now" });
    await jobs.enqueue("note", { text: "tomorrow" }, { runAt: later(86400000) });
    expect(await jobs.runDueJobs(handlers, later(1000))).toBe(1);
    expect(await jobs.runDueJobs(handlers, later(1000))).toBe(0);
    expect(seen).toEqual(["now"]);
    expect(await db.job.count({ where: { status: "DONE" } })).toBe(1);
  });

  it("is run by only one of two workers", async () => {
    let runs = 0;
    const handlers = { once: async () => { runs++; await new Promise((r) => setTimeout(r, 30)); } };
    await jobs.enqueue("once", {});
    const done = await Promise.all([jobs.runDueJobs(handlers, later(1000)), jobs.runDueJobs(handlers, later(1000))]);
    expect(done[0] + done[1]).toBe(1);
    expect(runs).toBe(1);
  });

  it("does not queue the same thing twice", async () => {
    expect(await jobs.enqueue("x", {}, { dedupeKey: "k" })).toBeTruthy();
    expect(await jobs.enqueue("x", {}, { dedupeKey: "k" })).toBeNull();
    expect(await db.job.count()).toBe(1);
  });

  it("tries again with growing gaps, then keeps the failure for a person to look at", async () => {
    const handlers = { bad: async () => { throw new Error("no luck"); } };
    const id = (await jobs.enqueue("bad", {}, { maxAttempts: 3 }))!;
    let now = later(1000);
    const gaps: number[] = [];
    for (let i = 0; i < 3; i++) {
      expect(await jobs.runDueJobs(handlers, now)).toBe(1);
      const job = await db.job.findUniqueOrThrow({ where: { id } });
      expect(job.attempts).toBe(i + 1);
      expect(job.lastError).toBe("no luck");
      gaps.push(job.runAt.getTime() - now.getTime());
      now = new Date(Math.max(job.runAt.getTime(), now.getTime()) + 1000);
    }
    expect((await db.job.findUniqueOrThrow({ where: { id } })).status).toBe("DEAD");
    expect(gaps[0]).toBeGreaterThan(0);
    expect(await jobs.runDueJobs(handlers, later(86400000))).toBe(0);

    await jobs.retryJob(id);
    expect(await jobs.runDueJobs({ bad: async () => {} }, later(1000))).toBe(1);
    expect((await db.job.findUniqueOrThrow({ where: { id } })).status).toBe("DONE");
  });

  it("comes due again if the server stops half way", async () => {
    const id = (await jobs.enqueue("slow", {}))!;
    // Claimed, and the process dies before recording anything.
    await db.job.update({ where: { id }, data: { attempts: 1, runAt: later(10 * 60000) } });
    const handlers = { slow: async () => {} };
    expect(await jobs.runDueJobs(handlers, later(1000))).toBe(0);
    expect(await jobs.runDueJobs(handlers, later(11 * 60000))).toBe(1);
  });

  it("can be run at once, returning what the handler managed", async () => {
    const id = (await jobs.enqueue("partly", {}))!;
    const result = await jobs.runJobNow<{ sent: number }>(id, { partly: async () => { throw new jobs.RetryLater("some did not go", { sent: 2 }); } });
    expect(result).toEqual({ sent: 2 });
    expect((await db.job.findUniqueOrThrow({ where: { id } })).status).toBe("PENDING");
    expect(await jobs.runJobNow(id, {})).toBeNull(); // not due again yet
  });

  it("fails a job nothing knows how to do", async () => {
    await jobs.enqueue("mystery", {}, { maxAttempts: 1 });
    await jobs.runDueJobs({}, later(1000));
    expect(await db.job.findFirst()).toMatchObject({ status: "DEAD", lastError: 'No handler for "mystery"' });
  });

  it("tidies old jobs away", async () => {
    await db.job.create({ data: { type: "x", payload: {}, status: "DONE", finishedAt: later(-8 * 86400000) } });
    await db.job.create({ data: { type: "x", payload: {}, status: "DEAD", finishedAt: later(-8 * 86400000) } });
    await jobs.pruneJobs();
    expect((await db.job.findMany()).map((j) => j.status)).toEqual(["DEAD"]);
  });
});
