import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { env } from "./env";

const MIN_FILL_MS = 3000;
const MAX_FORM_AGE_MS = 24 * 60 * 60 * 1000;
/** Far above what a club receives, so hitting it means a bot is at work. */
export const HOURLY_CAP = 30;

const sign = (ts: string) => createHmac("sha256", env.sessionSecret).update(`contact:${ts}`).digest("base64url");

/** Put in the form when it is shown, so a submission can prove the page was opened a moment ago. */
export const formStamp = (now = Date.now()) => `${now}.${sign(String(now))}`;

export function stampOk(stamp: unknown, now = Date.now()): boolean {
  const [ts, mac] = String(stamp ?? "").split(".");
  if (!ts || !mac) return false;
  const a = Buffer.from(mac);
  const b = Buffer.from(sign(ts));
  const age = now - Number(ts);
  return a.length === b.length && timingSafeEqual(a, b) && age >= MIN_FILL_MS && age <= MAX_FORM_AGE_MS;
}

/** Advertising bots carry links; a genuine enquiry has at most one. */
export function looksLikeSpam(m: { name: string; subject: string; body: string }): boolean {
  const links = (s: string) => (s.match(/https?:\/\/|www\.|\[url|<a\s/gi) ?? []).length;
  return links(m.name) + links(m.subject) > 0 || links(m.body) > 1;
}

export const senderKeys = (email: string) => {
  const e = email.trim().toLowerCase();
  return [e, e.slice(e.lastIndexOf("@"))];
};

export async function isBlocked(email: string) {
  return (await db.blockedSender.count({ where: { value: { in: senderKeys(email) } } })) > 0;
}

/** Block an address and remove everything it has sent. */
export async function blockSender(email: string) {
  const value = email.trim().toLowerCase();
  if (!value.includes("@")) return 0;
  await db.blockedSender.upsert({ where: { value }, create: { value }, update: {} });
  const where = value.startsWith("@") ? { endsWith: value, mode: "insensitive" as const } : { equals: value, mode: "insensitive" as const };
  return (await db.contactMessage.deleteMany({ where: { email: where } })).count;
}
