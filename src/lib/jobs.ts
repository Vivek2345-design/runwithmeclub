// Background work that survives a restart: written to the database first, then run, retried with growing gaps, and
// kept for an admin to look at if it still fails ("dead letters").
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { backoffMs } from "./http";

export type JobHandler = (payload: never, job: { id: string; attempts: number }) => Promise<unknown>;
export type Handlers = Record<string, JobHandler>;

/** Thrown by a handler to be tried again later, keeping what it managed to do this time. */
export class RetryLater extends Error {
  constructor(message: string, readonly result?: unknown) {
    super(message);
  }
}

// A claimed job is invisible to others for this long. If the server dies mid-way, it becomes due again.
const LEASE_MS = 10 * 60 * 1000;

type Writer = Pick<typeof db, "job">;
// `tx` queues the job together with other changes; do not combine it with `dedupeKey` there.
export type Enqueue = { runAt?: Date; dedupeKey?: string; maxAttempts?: number; tx?: Writer };

/** Returns the job's id, or null when the same dedupe key is already queued or done. */
export async function enqueue(type: string, payload: object, { runAt, dedupeKey, maxAttempts, tx = db }: Enqueue = {}): Promise<string | null> {
  try {
    const job = await tx.job.create({ data: { type, payload: payload as Prisma.InputJsonValue, runAt, dedupeKey, maxAttempts }, select: { id: true } });
    return job.id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}

type Claimed = { id: string; type: string; payload: unknown; attempts: number; maxAttempts: number };

/** Takes one due job (or the one named), so that no other worker or server runs it at the same time. */
async function claim(now: Date, id: string | null): Promise<Claimed | undefined> {
  const [job] = await db.$queryRaw<Claimed[]>`
    UPDATE "Job" SET "runAt" = ${new Date(now.getTime() + LEASE_MS)}, "attempts" = "attempts" + 1
    WHERE "id" = (SELECT "id" FROM "Job" WHERE "status" = 'PENDING' AND "runAt" <= ${now} AND (${id}::text IS NULL OR "id" = ${id}) ORDER BY "runAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING "id", "type", "payload", "attempts", "maxAttempts"`;
  return job;
}

/** Runs the jobs that are due, one at a time so a backlog never swamps the server. Returns how many were run. */
export async function runDueJobs(handlers: Handlers, now = new Date(), limit = 5): Promise<number> {
  let done = 0;
  for (; done < limit; done++) {
    const job = await claim(now, null);
    if (!job) break;
    await runOne(handlers, job, now);
  }
  return done;
}

/** Runs a job just queued, without waiting for the worker. Returns what the handler returned, or null. */
export async function runJobNow<T>(id: string, handlers: Handlers): Promise<T | null> {
  const now = new Date(Date.now() + 1000);
  const job = await claim(now, id);
  return job ? ((await runOne(handlers, job, now)) as T | null) : null;
}

async function runOne(handlers: Handlers, job: Claimed, now: Date): Promise<unknown> {
  let error: string | null = null;
  let result: unknown = null;
  try {
    const handler = handlers[job.type];
    if (!handler) throw new Error(`No handler for "${job.type}"`);
    result = await handler(job.payload as never, job);
  } catch (e) {
    if (e instanceof RetryLater) result = e.result;
    error = (e instanceof Error ? e.message : String(e)).split("\n")[0].slice(0, 300);
    console.error(JSON.stringify({ level: "error", event: "job_failed", type: job.type, attempt: job.attempts, message: error }));
  }
  const data = !error
    ? { status: "DONE", finishedAt: new Date(), lastError: null }
    : job.attempts >= job.maxAttempts
      ? { status: "DEAD", finishedAt: new Date(), lastError: error }
      // 1, 2, 4, 8 ... minutes, randomised, at most 6 hours.
      : { status: "PENDING", lastError: error, runAt: new Date(now.getTime() + backoffMs(job.attempts - 1, 60_000, 6 * 3600_000)) };
  await db.job.updateMany({ where: { id: job.id }, data }).catch((e) => console.error("[jobs] could not record the result", e));
  return result;
}

export const retryJob = (id: string) => db.job.updateMany({ where: { id, status: "DEAD" }, data: { status: "PENDING", attempts: 0, runAt: new Date(), finishedAt: null } });
export const discardJob = (id: string) => db.job.deleteMany({ where: { id, status: { in: ["DEAD", "PENDING"] } } });

export async function pruneJobs(now = new Date()) {
  const before = (days: number) => ({ lt: new Date(now.getTime() - days * 86400000) });
  await db.job.deleteMany({ where: { OR: [{ status: "DONE", finishedAt: before(7) }, { status: "DEAD", finishedAt: before(90) }] } });
}
