import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";

export const RESET_TTL_MS = 60 * 60 * 1000;

export const hashToken = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** Creates a one-hour reset token for the user (invalidating earlier ones) and returns the raw value to email. Only its hash is stored. */
export async function createResetToken(userId: string): Promise<string> {
  const raw = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.passwordResetToken.deleteMany({ where: { userId } }),
    db.passwordResetToken.create({ data: { userId, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + RESET_TTL_MS) } }),
  ]);
  return raw;
}

/** Returns the token row (with its user) if the raw token is unused, unexpired, and the account is active. */
export async function findValidToken(raw: string) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(raw)) return null;
  const t = await db.passwordResetToken.findUnique({ where: { tokenHash: hashToken(raw) }, include: { user: true } });
  if (!t || t.usedAt || t.expiresAt < new Date() || t.user.status !== "ACTIVE") return null;
  return t;
}

/**
 * Sets the new password and uses up the link, in one step. Deleting the token first means that of two requests
 * arriving together only one can win. Every signed-in session of the account is ended.
 */
export async function consumeResetToken(raw: string, passwordHash: string): Promise<boolean> {
  const t = await findValidToken(raw);
  if (!t) return false;
  return db.$transaction(async (tx) => {
    const used = await tx.passwordResetToken.deleteMany({ where: { id: t.id, usedAt: null } });
    if (used.count !== 1) return false;
    await tx.user.update({ where: { id: t.userId }, data: { passwordHash, sessionEpoch: { increment: 1 } } });
    await tx.session.deleteMany({ where: { userId: t.userId } });
    await tx.passwordResetToken.deleteMany({ where: { userId: t.userId } });
    return true;
  });
}
