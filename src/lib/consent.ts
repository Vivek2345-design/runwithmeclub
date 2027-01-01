// What members agreed to, and when. Rows are only added, so the history shows every change.
import { db } from "./db";

/** The date of the Terms, Privacy Policy and Code of Conduct in force. Change it when those pages change. */
export const POLICY_VERSION = "2027-01";

export type ConsentKind = "TERMS" | "EMAIL_UPDATES" | "GUARDIAN";
export type ConsentSource = "signup" | "profile" | "unsubscribe" | "guardian";

export const CONSENT_LABELS: Record<ConsentKind, string> = {
  TERMS: "Terms, Privacy Policy and Code of Conduct",
  EMAIL_UPDATES: "Club news and event emails",
  GUARDIAN: "Parent or guardian consent",
};

type Writer = Pick<typeof db, "consentRecord">;

export function recordConsent(userId: string, kind: ConsentKind, granted: boolean, source: ConsentSource, detail?: string, tx: Writer = db) {
  return tx.consentRecord.create({ data: { userId, kind, granted, source, detail: detail ?? null, version: POLICY_VERSION } });
}

export const consentHistory = (userId: string) => db.consentRecord.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30 });
