// Sending one message to many members from the job queue: in batches, remembering which batches have gone, so that
// a restart or a failure is picked up where it stopped.
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { sendBatch, type Mail } from "./email";
import { env } from "./env";
import { RetryLater } from "./jobs";

const SIZE = 50;

export type BulkPayload = { ids: string[]; sent?: number[]; delivered?: number };
export type Outcome = { sent: number; failed: number };

/**
 * `ids` is who was to get it when it was sent; `build` turns a batch of them into messages (dropping anyone who has
 * left or unsubscribed since). Throws RetryLater, carrying the totals so far, if some batches did not go.
 */
export async function sendToMembers<P extends BulkPayload>(
  job: { id: string },
  payload: P,
  build: (ids: string[]) => Promise<Mail[]>,
  record: (outcome: Outcome) => Promise<unknown> = async () => {},
): Promise<Outcome> {
  const done = new Set(payload.sent ?? []);
  let delivered = payload.delivered ?? 0;
  let failed = 0;
  const batches = Math.ceil(payload.ids.length / SIZE);
  for (let n = 0; n < batches; n++) {
    if (done.has(n)) continue;
    const mails = await build(payload.ids.slice(n * SIZE, (n + 1) * SIZE));
    const r = await sendBatch(mails, SIZE, `job-${job.id}-${n}`);
    delivered += r.sent;
    failed += r.failed;
    if (!r.failed) {
      done.add(n);
      await db.job.updateMany({ where: { id: job.id }, data: { payload: { ...payload, sent: [...done], delivered } as unknown as Prisma.InputJsonValue } });
    }
    // Out of allowance: the rest will not go either, so stop asking.
    if (r.quota) {
      failed += Math.max(0, payload.ids.length - (n + 1) * SIZE);
      break;
    }
    if (n + 1 < batches) await new Promise((resolve) => setTimeout(resolve, 600));
  }
  const outcome = { sent: delivered, failed };
  await record(outcome);
  // Without an email key (development) there is nothing to try again.
  if (failed && env.resendApiKey) throw new RetryLater(`${failed} emails did not go`, outcome);
  return outcome;
}
