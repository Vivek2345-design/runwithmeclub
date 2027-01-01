// 16 and 17 year olds may join, but India's data protection law treats anyone under 18 as a child, so a parent or
// guardian has to agree. New members wait for that answer; members who joined earlier are asked, not blocked.
import { randomBytes } from "node:crypto";
import { BRAND } from "./brand";
import { recordConsent } from "./consent";
import { db } from "./db";
import { env } from "./env";
import { mail, sendSecretEmail } from "./email";
import { ageOn } from "./member-fields";
import { hashToken } from "./reset";

export const ADULT_AGE = 18;
const LINK_DAYS = 7;

export const isMinor = (dateOfBirth: Date | null | undefined, now = new Date()) => Boolean(dateOfBirth) && ageOn(dateOfBirth!, now) < ADULT_AGE;

type Member = { dateOfBirth: Date | null; guardianStatus: string | null };

/** True while the member area stays closed. It opens by itself on the 18th birthday. */
export const guardianPending = (user: Member, now = new Date()) => user.guardianStatus === "PENDING" && isMinor(user.dateOfBirth, now);

/** True for a member under 18 who joined without consent being asked for. They are reminded, not blocked. */
export const guardianMissing = (user: Member, now = new Date()) => (user.guardianStatus === null || user.guardianStatus === "ASKED") && isMinor(user.dateOfBirth, now);

/**
 * Emails the parent or guardian a link. Keeps a pending member pending; marks anyone else as asked. Earlier links
 * stop working. The link is a secret, so the email is never stored.
 */
export async function askGuardian(userId: string, guardian: { name: string; email: string }): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.guardianStatus === "GRANTED" || !isMinor(user.dateOfBirth)) return false;
  const email = guardian.email.trim().toLowerCase();
  if (email === user.email) return false;
  const token = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.guardianRequest.deleteMany({ where: { userId } }),
    db.guardianRequest.create({ data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + LINK_DAYS * 86400000) } }),
    db.user.update({ where: { id: userId }, data: { guardianName: guardian.name.trim(), guardianEmail: email, guardianStatus: user.guardianStatus === "PENDING" ? "PENDING" : "ASKED" } }),
  ]);
  return sendSecretEmail(
    mail(
      email,
      `${user.name.split(" ")[0]} needs your consent to join ${BRAND}`,
      `Hello ${guardian.name.trim()},\n\n${user.name} gave your email address as their parent or guardian while joining ${BRAND}, a running club. Because they are under 18, we need your consent.\n\nThe button below shows what information we hold and lets you agree or refuse. The link works for ${LINK_DAYS} days. If you don't know this person, please ignore this email.`,
      { label: "Review and respond", url: `${env.appUrl}/guardian/${token}` },
    ),
  );
}

export async function findGuardianRequest(token: string) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
  const r = await db.guardianRequest.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  return r && r.expiresAt > new Date() ? r : null;
}

export async function grantConsent(token: string, confirmedName: string): Promise<boolean> {
  const r = await findGuardianRequest(token);
  if (!r) return false;
  return db.$transaction(async (tx) => {
    // The link is used up first, so that two answers cannot both count.
    if ((await tx.guardianRequest.deleteMany({ where: { id: r.id } })).count !== 1) return false;
    await tx.user.update({ where: { id: r.userId }, data: { guardianStatus: "GRANTED", guardianName: confirmedName } });
    await recordConsent(r.userId, "GUARDIAN", true, "guardian", `${confirmedName} (${r.user.guardianEmail})`, tx);
    return true;
  });
}

/** The parent or guardian refused: the account and everything in it is removed, as they are entitled to ask. */
export async function refuseConsent(token: string): Promise<boolean> {
  const r = await findGuardianRequest(token);
  if (!r) return false;
  await db.$transaction([db.user.delete({ where: { id: r.userId } }), db.emailOutbox.deleteMany({ where: { to: r.user.email } })]);
  return true;
}
