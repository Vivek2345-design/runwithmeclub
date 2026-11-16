import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";

/** Signed, non-expiring token so an emailed "unsubscribe" link works without logging in and can't be forged for other members. */
export function unsubToken(userId: string): string {
  return createHmac("sha256", env.sessionSecret).update(`unsub:${userId}`).digest("base64url");
}

export function verifyUnsubToken(userId: string, token: string): boolean {
  const a = Buffer.from(unsubToken(userId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const unsubUrl = (userId: string) => `${env.appUrl}/unsubscribe?u=${encodeURIComponent(userId)}&t=${unsubToken(userId)}`;
