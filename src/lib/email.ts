import { BRAND, CONTACT_EMAIL, LEGAL_ENTITY } from "./brand";
import { db } from "./db";
import { env } from "./env";
import { backoffMs, request, sleep } from "./http";

export type Mail = { to: string; subject: string; text: string; html?: string; replyTo?: string; headers?: Record<string, string> };

const noKey = (m: Mail) => {
  if (process.env.NODE_ENV === "production") console.error(`[email] RESEND_API_KEY is not set; dropped "${m.subject}"`);
  else console.log(`\n[email:dev] To: ${m.to}\nSubject: ${m.subject}\n${m.text}\n`);
  return false;
};

type Outcome = { ok: true } | { ok: false; permanent: boolean; error: string };

/** One request to Resend. The key makes a repeat of the same message harmless for 24 hours. Never throws. */
async function deliver(m: Mail, key: string): Promise<Outcome> {
  try {
    const res = await request("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.resendApiKey}`, "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(payload(m)),
    });
    if (res.ok) return { ok: true };
    const error = `${res.status}: ${(await res.text()).slice(0, 200)}`;
    console.error(`[email] Resend rejected "${m.subject}" (${error})`);
    // A message Resend calls invalid will never go. Limits, outages and a wrong key can all pass.
    return { ok: false, permanent: res.status === 400 || res.status === 422, error };
  } catch (e) {
    console.error("[email] send failed", e);
    return { ok: false, permanent: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Sends an email through Resend. Never throws: a failed email must not break signup or registration.
 * It is written to the outbox first, so if this try fails or the server restarts, it is tried again for about a day.
 * Without RESEND_API_KEY (local development) the message is printed to the server console instead.
 */
export async function sendEmail(m: Mail): Promise<boolean> {
  if (!env.resendApiKey) return noKey(m);
  let id: string | undefined;
  try {
    const data = { to: m.to, subject: m.subject, text: m.text, html: payload(m).html, replyTo: m.replyTo, nextAttemptAt: new Date(Date.now() + LEASE_MS) };
    ({ id } = await db.emailOutbox.create({ data, select: { id: true } }));
  } catch (e) {
    console.error("[email] could not queue, sending without a second chance", e);
  }
  const outcome = await deliver(m, id ?? crypto.randomUUID());
  if (id) await record(id, 0, outcome);
  return outcome.ok;
}

/** One try, not queued: for senders that have their own way of trying again. */
export async function sendEmailOnce(m: Mail): Promise<boolean> {
  return env.resendApiKey ? (await deliver(m, crypto.randomUUID())).ok : noKey(m);
}

/** For messages that carry a secret link. They are never written to the database; a few quick tries, then give up. */
export async function sendSecretEmail(m: Mail): Promise<boolean> {
  if (!env.resendApiKey) return noKey(m);
  const key = crypto.randomUUID();
  for (let attempt = 0; attempt < 3; attempt++) {
    const outcome = await deliver(m, key);
    if (outcome.ok) return true;
    if (outcome.permanent) break;
    await sleep(backoffMs(attempt, 2000));
  }
  return false;
}

// ---------- The outbox: retries with growing gaps, then "dead letters" an admin can see ----------

/** Minutes between tries: about 20 hours in all, inside Resend's 24-hour protection against sending twice. */
export const RETRY_MINUTES = [1, 5, 30, 120, 360, 720];
const LEASE_MS = 5 * 60 * 1000;

async function record(id: string, triedBefore: number, outcome: Outcome) {
  const attempts = triedBefore + 1;
  const wait = RETRY_MINUTES[triedBefore];
  const data = outcome.ok
    ? { status: "SENT", attempts, sentAt: new Date(), lastError: null }
    : outcome.permanent || wait === undefined
      ? { status: "DEAD", attempts, lastError: outcome.error }
      : { status: "PENDING", attempts, lastError: outcome.error, nextAttemptAt: new Date(Date.now() + wait * 60_000 * (1 - Math.random() / 4)) };
  // updateMany, so a message removed in the meantime (account deleted) is not an error.
  await db.emailOutbox.updateMany({ where: { id }, data }).catch((e) => console.error("[email] could not record a try", e));
}

/** Sends the messages that are due, a few at a time so a backlog never floods the provider. */
export async function drainOutbox(now = new Date(), { limit = 20, pauseMs = 600 } = {}): Promise<number> {
  if (!env.resendApiKey) return 0;
  // Claiming pushes the next try back, so that two servers never send the same message. A claim lapses by itself.
  const due = await db.$queryRaw<{ id: string; to: string; subject: string; text: string; html: string; replyTo: string | null; attempts: number }[]>`
    UPDATE "EmailOutbox" SET "nextAttemptAt" = ${new Date(now.getTime() + LEASE_MS)}
    WHERE "id" IN (SELECT "id" FROM "EmailOutbox" WHERE "status" = 'PENDING' AND "nextAttemptAt" <= ${now} ORDER BY "nextAttemptAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING *`;
  for (const [i, row] of due.entries()) {
    if (i) await sleep(pauseMs);
    await record(row.id, row.attempts, await deliver({ to: row.to, subject: row.subject, text: row.text, html: row.html, replyTo: row.replyTo ?? undefined }, row.id));
  }
  return due.length;
}

/** Old messages are removed: they hold names and addresses, and are only kept long enough to be useful. */
export async function pruneOutbox(now = new Date()) {
  const before = (days: number) => ({ lt: new Date(now.getTime() - days * 24 * 60 * 60 * 1000) });
  await db.emailOutbox.deleteMany({ where: { OR: [{ status: "SENT", createdAt: before(30) }, { status: "DEAD", createdAt: before(90) }] } });
}

/** The background worker: every minute it retries what is due. */
export function startOutbox() {
  let busy = false;
  let prunedAt = 0;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await drainOutbox();
      if (Date.now() - prunedAt > 60 * 60 * 1000) {
        prunedAt = Date.now();
        await pruneOutbox();
      }
    } catch (e) {
      console.error("[email] outbox run failed", e);
    } finally {
      busy = false;
    }
  }, 60_000).unref();
}

function payload(m: Mail) {
  return { from: env.emailFrom, to: [m.to], subject: m.subject, text: m.text, html: m.html ?? layout(m.subject, m.text), reply_to: m.replyTo ?? CONTACT_EMAIL, ...(m.headers ? { headers: m.headers } : {}) };
}

export type BatchResult = { sent: number; failed: number; quota?: boolean };

/**
 * Sends many emails through Resend's batch endpoint (up to 100 per request; we use 50), one batch at a time so we stay
 * under Resend's request-rate limit. Stops early if the daily/monthly quota is hit. Never throws.
 * With `key`, Resend ignores a repeat of the same batch for 24 hours, so a retry after a crash does not send twice.
 */
export async function sendBatch(mails: Mail[], size = 50, key?: string): Promise<BatchResult> {
  if (mails.length === 0) return { sent: 0, failed: 0 };
  if (!env.resendApiKey) {
    if (process.env.NODE_ENV === "production") console.error(`[email] RESEND_API_KEY is not set; dropped ${mails.length} emails "${mails[0].subject}"`);
    else console.log(`\n[email:dev] batch of ${mails.length} to: ${mails.map((m) => m.to).slice(0, 5).join(", ")}${mails.length > 5 ? ", ..." : ""}\nSubject: ${mails[0].subject}\n${mails[0].text}\n`);
    return { sent: 0, failed: mails.length };
  }
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < mails.length; i += size) {
    const chunk = mails.slice(i, i + size);
    let ok = false;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      try {
        const res = await request("https://api.resend.com/emails/batch", {
          method: "POST",
          headers: { Authorization: `Bearer ${env.resendApiKey}`, "Content-Type": "application/json", ...(key ? { "Idempotency-Key": `${key}-${i}` } : {}) },
          body: JSON.stringify(chunk.map(payload)),
        });
        if (res.ok) { ok = true; break; }
        const text = (await res.text()).slice(0, 200);
        // The key was already used: an earlier try delivered this batch (someone has since left the list).
        if (res.status === 409 && text.includes("invalid_idempotent_request")) { ok = true; break; }
        console.error(`[email] Resend rejected a batch of ${chunk.length} (${res.status}): ${text}`);
        if (res.status === 429 && /quota/i.test(text)) { failed += mails.length - sent; return { sent, failed, quota: true }; }
        if (res.status !== 429) break; // a bad request will not succeed on retry
        await sleep(1500);
      } catch (e) {
        console.error("[email] batch send failed", e);
        await sleep(1000);
      }
    }
    if (ok) sent += chunk.length; else failed += chunk.length;
    if (i + size < mails.length) await sleep(600);
  }
  return { sent, failed };
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Minimal, widely compatible HTML wrapper. `body` is plain text; paragraphs split on blank lines, links are made clickable. */
export function layout(title: string, body: string, cta?: { label: string; url: string }, footer?: string): string {
  const paras = body.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;line-height:1.6">${esc(p).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#c43d0b">$1</a>')}</p>`).join("");
  const button = cta ? `<p style="margin:22px 0"><a href="${esc(cta.url)}" style="background:#c43d0b;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;display:inline-block">${esc(cta.label)}</a></p>` : "";
  return `<!doctype html><html><body style="margin:0;background:#f7f6f2;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#12161c">
<div style="max-width:560px;margin:0 auto;padding:28px 16px">
<div style="font-size:20px;font-weight:800;margin-bottom:18px">${esc(BRAND.replace(/Club$/, ""))}<span style="color:#c43d0b">Club</span></div>
<div style="background:#fff;border:1px solid #e6e3da;border-radius:14px;padding:26px">
<h1 style="font-size:20px;margin:0 0 14px">${esc(title)}</h1>${paras}${button}</div>
<p style="color:#5d6877;font-size:12px;margin:16px 4px">${footer ? `${esc(footer).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#5d6877">$1</a>')}<br><br>` : ""}${esc(BRAND)} &middot; ${esc(LEGAL_ENTITY)} &middot; <a href="mailto:${CONTACT_EMAIL}" style="color:#5d6877">${CONTACT_EMAIL}</a></p>
</div></body></html>`;
}

export function mail(to: string, subject: string, body: string, cta?: { label: string; url: string }, replyTo?: string): Mail {
  return { to, subject, text: cta ? `${body}\n\n${cta.label}: ${cta.url}` : body, html: layout(subject, body, cta), replyTo };
}
