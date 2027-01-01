// Two-step sign-in for an account: switching it on, checking codes, switching it off.
import { decrypt, encrypt } from "./crypto";
import { db } from "./db";
import { hashRecoveryCode, matchTotp, newRecoveryCodes, newTotpSecret, normalizeRecoveryCode } from "./totp";

type Account = { id: string; totpSecret: string | null; totpEnabledAt: Date | null };

const OFF = { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryHashes: [] };

/** The secret being set up. Made once, so reloading the page does not change what the app has already scanned. */
export async function enrollmentSecret(user: Account): Promise<string | null> {
  if (user.totpEnabledAt) return null;
  return user.totpSecret ? decrypt(user.totpSecret) : null;
}

export async function beginEnrollment(userId: string) {
  await db.user.updateMany({ where: { id: userId, totpEnabledAt: null }, data: { totpSecret: encrypt(newTotpSecret()), totpLastStep: null } });
}

export async function cancelEnrollment(userId: string) {
  await db.user.updateMany({ where: { id: userId, totpEnabledAt: null }, data: { totpSecret: null } });
}

/** Switches two-step on once a code proves the app has the secret. Returns the recovery codes, shown only now. */
export async function confirmEnrollment(userId: string, code: string, now = Date.now()): Promise<string[] | null> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user?.totpSecret || user.totpEnabledAt) return null;
  const step = matchTotp(decrypt(user.totpSecret), code, null, now);
  if (step === null) return null;
  const codes = newRecoveryCodes();
  const done = await db.user.updateMany({
    where: { id: userId, totpEnabledAt: null },
    data: { totpEnabledAt: new Date(), totpLastStep: step, recoveryHashes: codes.map(hashRecoveryCode) },
  });
  return done.count === 1 ? codes : null;
}

/** True if this is the code from the app, or an unused recovery code. Each works once. */
export async function checkSecondStep(userId: string, input: string, now = Date.now()): Promise<"app" | "recovery" | null> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user?.totpEnabledAt || !user.totpSecret) return null;
  const digits = input.replace(/\s/g, "");
  if (/^\d{6}$/.test(digits)) {
    const step = matchTotp(decrypt(user.totpSecret), digits, user.totpLastStep, now);
    if (step === null) return null;
    // Conditional, so that the same code sent twice at once is accepted once.
    const used = await db.user.updateMany({ where: { id: userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } });
    return used.count === 1 ? "app" : null;
  }
  if (normalizeRecoveryCode(input).length !== 10) return null;
  const hash = hashRecoveryCode(input);
  const used = await db.$executeRaw`UPDATE "User" SET "recoveryHashes" = array_remove("recoveryHashes", ${hash}) WHERE "id" = ${userId} AND ${hash} = ANY("recoveryHashes")`;
  return used === 1 ? "recovery" : null;
}

export async function replaceRecoveryCodes(userId: string): Promise<string[]> {
  const codes = newRecoveryCodes();
  const done = await db.user.updateMany({ where: { id: userId, totpEnabledAt: { not: null } }, data: { recoveryHashes: codes.map(hashRecoveryCode) } });
  return done.count === 1 ? codes : [];
}

export async function disableTwoStep(userId: string) {
  await db.user.updateMany({ where: { id: userId }, data: OFF });
}
