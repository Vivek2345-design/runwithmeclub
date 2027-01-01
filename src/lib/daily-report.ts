import { db } from "./db";
import { mail, sendEmailOnce } from "./email";
import { env } from "./env";
import { RUNNING_STATUSES } from "./event-status";
import { fmtDateLong, inr } from "./format";
import { dayKey } from "./metrics";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Midnight in India at the start of a "yyyy-mm-dd" day. */
const istStart = (day: string) => new Date(`${day}T00:00:00+05:30`);

/** Registrations for every published event that had not yet taken place on `day` (an IST date). Null when there is none. */
export async function buildReport(day: string): Promise<{ subject: string; body: string } | null> {
  const from = istStart(day);
  const to = new Date(from.getTime() + DAY_MS);
  const isNew = (d: Date) => d >= from && d < to;
  const events = await db.event.findMany({
    where: { status: { in: RUNNING_STATUSES }, startsAt: { gte: from } },
    orderBy: { startsAt: "asc" },
    include: {
      entries: { where: { status: "CONFIRMED", createdAt: { lt: to } }, orderBy: { createdAt: "asc" } },
      registrations: { where: { status: { in: ["GOING", "WAITLIST"] }, createdAt: { lt: to } }, orderBy: { createdAt: "asc" }, include: { user: { select: { name: true } } } },
    },
  });
  if (events.length === 0) return null;

  const blocks = events.map((e) => {
    const head = `${e.title}\n${fmtDateLong(e.startsAt)}`;
    if (e.registrationUrl) return `${head}\nRegistration happens on an external link, so there are no numbers here.`;
    let lines: string[];
    let fresh: string[];
    if (e.openForm) {
      const done = e.entries.filter((x) => !e.addonRequired || x.addonPaid);
      lines = [`Registered: ${done.length}${e.capacity ? ` of ${e.capacity}` : ""}`];
      if (e.addonLabel) {
        const paid = e.entries.filter((x) => x.addonPaid).length;
        lines.push(`${e.addonLabel}: ${paid} paid, ${inr(paid * e.addonPriceInr)}`);
      }
      fresh = done.filter((x) => isNew(x.createdAt)).map((x) => `- ${x.name}${e.addonLabel && x.addon ? (x.addonPaid ? " (paid)" : " (not paid)") : ""}`);
    } else {
      const going = e.registrations.filter((r) => r.status === "GOING");
      lines = [`Registered: ${going.length}${e.capacity ? ` of ${e.capacity}` : ""}`];
      if (going.length < e.registrations.length) lines.push(`Waitlist: ${e.registrations.length - going.length}`);
      fresh = e.registrations.filter((r) => isNew(r.createdAt)).map((r) => `- ${r.user.name}${r.status === "WAITLIST" ? " (waitlist)" : ""}`);
    }
    return [head, ...lines, `New on ${fmtDateLong(from)}: ${fresh.length}`, ...fresh].join("\n");
  });

  return { subject: `Registration report: ${fmtDateLong(from)}`, body: blocks.join("\n\n") };
}

export async function sendReport(day: string): Promise<"sent" | "nothing" | "failed"> {
  const to = env.reportEmails;
  const report = await buildReport(day);
  if (!report || to.length === 0) return "nothing";
  const cta = { label: "Open the admin", url: `${env.appUrl}/admin/events` };
  // Not queued: a report that fails is retried as a whole by runDailyReport.
  const results = await Promise.all(to.map((t) => sendEmailOnce(mail(t, report.subject, report.body, cta))));
  return results.every(Boolean) ? "sent" : "failed";
}

/** Sends the report for the day that just ended, once. The row is claimed first so two servers can't both send it. */
export async function runDailyReport(now = new Date()): Promise<"sent" | "nothing" | "failed" | "done"> {
  const day = dayKey(new Date(now.getTime() - DAY_MS));
  const claimed = await db.reportLog.createMany({ data: [{ day }], skipDuplicates: true });
  if (claimed.count === 0) return "done";
  const result = await sendReport(day).catch((e) => {
    console.error("[report] failed", e);
    return "failed" as const;
  });
  // Give the claim back so a later try can send it.
  if (result === "failed") await db.reportLog.delete({ where: { day } });
  return result;
}

/** Checks every minute, so the report leaves just after midnight IST, or on the next start if the server was down. */
export function startDailyReport() {
  let waitUntil = 0;
  setInterval(async () => {
    if (Date.now() < waitUntil) return;
    try {
      if ((await runDailyReport()) === "failed") waitUntil = Date.now() + 30 * 60 * 1000;
    } catch (e) {
      console.error("[report] check failed", e);
      waitUntil = Date.now() + 30 * 60 * 1000;
    }
  }, 60_000).unref();
}
