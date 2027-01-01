// Errors met by the server and by visitors' browsers, grouped by what went wrong, so a broken page is noticed without
// anyone having to report it. Addresses, numbers and anything secret are stripped before saving.
import { createHash } from "node:crypto";
import { rateLimited } from "./auth";
import { BRAND } from "./brand";
import { db } from "./db";
import { mail, sendEmail } from "./email";
import { env } from "./env";
import { isEnabled } from "./flags";
import { routeLabel } from "./routes";

export type ErrorInput = { source: "server" | "browser"; message: string; route?: string | null; digest?: string | null };

// Browser reports can be sent by anyone, so only so many different ones are kept.
const MAX_OPEN_BROWSER = 200;

export function cleanMessage(message: string): string {
  return message
    .split("\n")[0]
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/(https?:\/\/[^\s?#]+)[?#][^\s'")]*/g, "$1")
    .replace(/\b(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{20,}\b/g, "[id]")
    .replace(/\+?\d[\d -]{7,}\d/g, "[number]")
    .trim()
    .slice(0, 200);
}

export async function recordError(input: ErrorInput): Promise<void> {
  try {
    const message = cleanMessage(input.message);
    if (!message) return;
    const route = input.route ? routeLabel(input.route) : null;
    const fingerprint = createHash("sha256").update(`${input.source}|${message.replace(/\d+/g, "0")}|${route ?? ""}`).digest("hex").slice(0, 32);
    if (input.source === "browser") {
      const known = await db.errorReport.findUnique({ where: { fingerprint }, select: { id: true } });
      if (!known && (await db.errorReport.count({ where: { source: "browser", resolvedAt: null } })) >= MAX_OPEN_BROWSER) return;
    }
    const row = await db.errorReport.upsert({
      where: { fingerprint },
      create: { fingerprint, source: input.source, message, route, digest: input.digest?.slice(0, 40) ?? null },
      update: { count: { increment: 1 }, lastSeenAt: new Date(), resolvedAt: null },
    });
    // Only server errors raise an alert: anyone could invent a browser one.
    if (row.count === 1 && input.source === "server") await alertAdmins(message, route);
  } catch (e) {
    console.error("[errors] could not record", e instanceof Error ? e.message.split("\n")[0] : e);
  }
}

async function alertAdmins(message: string, route: string | null) {
  if (!(await isEnabled("error_alerts", { role: "ADMIN" })) || rateLimited("error-alert", 1, 60 * 60 * 1000)) return;
  const admins = await db.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { email: true }, take: 5 });
  const body = `Something new went wrong on the website.\n\n${message}${route ? `\nPage: ${route}` : ""}\n\nFurther new errors in the next hour are listed on the page below without another email.`;
  for (const a of admins) await sendEmail(mail(a.email, `${BRAND}: new website error`, body, { label: "View errors", url: `${env.appUrl}/admin/system` }));
}

export const openErrors = () => db.errorReport.findMany({ where: { resolvedAt: null }, orderBy: { lastSeenAt: "desc" }, take: 50 });
export const resolveError = (id: string) => db.errorReport.updateMany({ where: { id }, data: { resolvedAt: new Date() } });
export const pruneErrors = (now = new Date()) => db.errorReport.deleteMany({ where: { lastSeenAt: { lt: new Date(now.getTime() - 90 * 86400000) } } });
