import type { Instrumentation } from "next";

// One line of JSON for every server error, so the host's log search can filter on "request_failed". The route is
// the file pattern (/reset-password/[token]), never the real address, so private links stay out of the logs. It is also
// kept under Admin > System, where the first of its kind emails the admins.
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as { message?: string; digest?: string };
  console.error(JSON.stringify({ level: "error", event: "request_failed", time: new Date().toISOString(), method: request.method, route: context.routePath, kind: context.routeType, digest: e.digest, message: e.message?.split("\n")[0]?.slice(0, 200) }));
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { recordError } = await import("./lib/errors");
    await recordError({ source: "server", message: e.message ?? String(err), route: context.routePath, digest: e.digest });
  }
};

// Runs once when the production server starts. Refuses to boot with unsafe configuration.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;

  // Without this, memory grows with every page view while traffic is steady.
  const { releaseAbortStacks } = await import("./lib/abort-stacks");
  releaseAbortStacks();

  const problems: string[] = [];
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length < 32 || /change-me/i.test(secret)) problems.push("SESSION_SECRET must be a random string of at least 32 characters");
  if (!/^https:\/\/[^/]+$/.test(process.env.APP_URL ?? "")) problems.push("APP_URL must be your site's https address with no trailing slash, e.g. https://runwithme.club");
  const db = process.env.DATABASE_URL ?? "";
  if (!db.startsWith("postgres")) problems.push("DATABASE_URL must be a PostgreSQL connection string");
  else if (/@(localhost|127\.0\.0\.1)[:/]/.test(db)) problems.push("DATABASE_URL points at localhost; use the Railway database URL");
  if (problems.length) throw new Error(`Invalid production configuration:\n - ${problems.join("\n - ")}`);

  if (!process.env.RESEND_API_KEY) console.warn("[config] RESEND_API_KEY is not set: password reset and notification emails will not be sent.");

  await warnAboutUnclaimedAdmins();

  const { startDailyReport } = await import("./lib/daily-report");
  startDailyReport();
  const { startOutbox } = await import("./lib/email");
  startOutbox();
  const { startWorker } = await import("./lib/worker");
  startWorker();
}

// Sign-up does not prove who owns an address, so an ADMIN_EMAILS entry without an account is open to the first
// person who registers it.
async function warnAboutUnclaimedAdmins() {
  try {
    const { env } = await import("./lib/env");
    const { db } = await import("./lib/db");
    const listed = env.adminEmails;
    if (!listed.length) return;
    const unclaimed = listed.length - (await db.user.count({ where: { email: { in: listed } } }));
    if (unclaimed > 0) console.warn(`[config] ${unclaimed} address(es) in ADMIN_EMAILS have no account yet. Whoever signs up with one becomes an admin: create the account now or remove the address.`);
  } catch (e) {
    console.error("[config] could not check ADMIN_EMAILS", e);
  }
}
