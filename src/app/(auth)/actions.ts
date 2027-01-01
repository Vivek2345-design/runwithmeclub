"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { hashPassword, rateLimited, safeNext, verifyPassword } from "@/lib/auth";
import { clientIpFrom } from "@/lib/client-ip";
import { recordConsent } from "@/lib/consent";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { mail, sendSecretEmail } from "@/lib/email";
import { isEnabled } from "@/lib/flags";
import { askGuardian, isMinor } from "@/lib/guardian";
import { checkSecondStep } from "@/lib/mfa";
import { welcomeEmail } from "@/lib/notify";
import { MIN_AGE, fields, parseDob } from "@/lib/member-fields";
import { consumeResetToken, createResetToken, findValidToken } from "@/lib/reset";
import { needsStravaConnection } from "@/lib/strava-gate";
import { createSession, destroySession, endSecondStep, pendingSecondStep, startSecondStep } from "@/lib/session";

const clientIp = async () => clientIpFrom(await headers());

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(200) });

export async function login(formData: FormData) {
  const next = safeNext(formData.get("next"));
  const q = (e: string) => `/login?error=${e}&next=${encodeURIComponent(next)}`;
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(q("invalid_credentials"));
  const { email, password } = parsed.data;

  // Three ceilings: guessing one account from one place, spraying many accounts from one place, and many places
  // guessing one account. Order matters: a blocked address stops adding to the account's own count.
  const ip = await clientIp();
  const window = 15 * 60 * 1000;
  if (rateLimited(`login-ip:${ip}`, 40, window) || rateLimited(`login:${ip}:${email}`, 8, window) || rateLimited(`login-email:${email}`, 30, window)) redirect(q("too_many"));

  const user = await db.user.findUnique({ where: { email } });
  const ok = verifyPassword(password, user?.passwordHash);
  if (!user || !ok) redirect(q("invalid_credentials"));
  if (user.status !== "ACTIVE") redirect(q("suspended"));

  if (user.totpEnabledAt) {
    await startSecondStep(user.id, next);
    redirect("/login/verify");
  }
  await signIn(user.id);
  redirect(next);
}

async function signIn(userId: string) {
  await db.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  await createSession(userId);
}

/** The second step of signing in: a code from the authenticator app, or a recovery code. */
export async function verifyTwoStep(formData: FormData) {
  const pending = await pendingSecondStep();
  if (!pending) redirect("/login?error=two_step_expired");
  const window = 15 * 60 * 1000;
  if (rateLimited(`2fa:${pending.userId}`, 8, window) || rateLimited(`2fa-ip:${await clientIp()}`, 30, window)) redirect("/login/verify?error=too_many");
  const how = await checkSecondStep(pending.userId, String(formData.get("code") ?? "").slice(0, 20));
  if (!how) redirect("/login/verify?error=bad_code");
  const user = await db.user.findUnique({ where: { id: pending.userId }, select: { status: true } });
  if (user?.status !== "ACTIVE") redirect("/login?error=suspended");
  await endSecondStep();
  await signIn(pending.userId);
  redirect(how === "recovery" ? "/profile/two-step?ok=recovery_used" : safeNext(pending.next));
}

export type SignupState = { errors: Record<string, string>; values: Record<string, string> } | null;

const signupSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name.").max(80),
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
    password: z.string().min(8, "Use at least 8 characters.").max(128),
    confirm: z.string(),
    dateOfBirth: z.string().refine((v) => parseDob(v) !== null, `Enter a valid date of birth. Members must be at least ${MIN_AGE}.`),
    phone: fields.phone,
    address: fields.address,
    city: fields.city,
    state: fields.state,
    pincode: fields.pincode,
    tshirtSize: fields.tshirtSize,
    guardianName: z.string().trim().max(80).optional(),
    guardianEmail: z.string().trim().toLowerCase().max(254).optional(),
    consent: z.literal("on", { message: "Please accept the Terms, Privacy Policy and Code of Conduct." }),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The two passwords don't match." });

const KEEP = ["name", "email", "dateOfBirth", "phone", "address", "city", "state", "pincode", "tshirtSize", "guardianName", "guardianEmail"];

/** What is still missing about the parent or guardian of an applicant under 18. */
function guardianErrors(d: { email: string; guardianName?: string; guardianEmail?: string }) {
  const errors: Record<string, string> = {};
  if ((d.guardianName ?? "").length < 2) errors.guardianName = "Enter your parent or guardian's name.";
  if (!z.email().safeParse(d.guardianEmail).success) errors.guardianEmail = "Enter their email address.";
  else if (d.guardianEmail === d.email) errors.guardianEmail = "Use their own email address, not yours.";
  return errors;
}

/** Returns field errors (and the typed values, minus passwords) so the form can be corrected without retyping. */
export async function signup(_prev: SignupState, formData: FormData): Promise<SignupState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const values = Object.fromEntries(KEEP.map((k) => [k, String(raw[k] ?? "")]));
  const parsed = signupSchema.safeParse(raw);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return { errors, values };
  }
  const d = parsed.data;
  const dateOfBirth = parseDob(d.dateOfBirth)!;
  // Under 18s join only once a parent or guardian agrees.
  const needsGuardian = isMinor(dateOfBirth) && (await isEnabled("guardian_consent"));
  if (needsGuardian) {
    const errors = guardianErrors(d);
    if (Object.keys(errors).length) return { errors, values };
  }
  if (rateLimited(`signup:${await clientIp()}`, 6, 60 * 60 * 1000)) return { errors: { _form: "Too many attempts. Please wait a few minutes." }, values };
  if (await db.user.findUnique({ where: { email: d.email } })) return { errors: { email: "An account with this email already exists. Try logging in instead." }, values };

  // The first account on an empty database, and any email in ADMIN_EMAILS, becomes an admin.
  const isFirst = (await db.user.count()) === 0;
  const role = isFirst || env.adminEmails.includes(d.email) ? "ADMIN" : "MEMBER";
  const user = await db.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: d.name, email: d.email, passwordHash: hashPassword(d.password), role, eventsSeenAt: new Date(),
        dateOfBirth, phone: d.phone, address: d.address, city: d.city, state: d.state, pincode: d.pincode, tshirtSize: d.tshirtSize,
        // A child's name is not put on public lists unless they choose it.
        showOnBoards: !isMinor(dateOfBirth),
        guardianStatus: needsGuardian ? "PENDING" : null,
      },
    });
    await recordConsent(created.id, "TERMS", true, "signup", undefined, tx);
    return created;
  });
  void welcomeEmail(d.name, d.email);
  await createSession(user.id);
  if (needsGuardian) {
    const asked = await askGuardian(user.id, { name: d.guardianName!, email: d.guardianEmail! });
    redirect(asked ? "/guardian-pending?ok=guardian_asked" : "/guardian-pending?error=guardian_not_sent");
  }
  // Strava is mandatory for members: go straight to Strava to connect, then land on the dashboard.
  redirect(needsStravaConnection({ role: user.role, stravaId: null }, env.requireStrava) ? "/api/strava/connect" : "/dashboard?ok=welcome");
}

export async function logout() {
  await destroySession();
  redirect("/");
}

const emailOnly = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

/** Always answers the same way, so the form can't be used to find out which emails have accounts. */
export async function requestPasswordReset(formData: FormData) {
  const p = emailOnly.safeParse(Object.fromEntries(formData));
  if (!p.success) redirect("/forgot-password?error=invalid");
  const ip = await clientIp();
  if (rateLimited(`reset-ip:${ip}`, 10, 60 * 60 * 1000) || rateLimited(`reset:${p.data.email}`, 3, 60 * 60 * 1000)) redirect("/forgot-password?error=too_many");
  const user = await db.user.findUnique({ where: { email: p.data.email } });
  if (user && user.status === "ACTIVE") {
    const token = await createResetToken(user.id);
    void sendSecretEmail(mail(user.email, "Reset your RunWithMeClub password", `Hi ${user.name.split(" ")[0]},\n\nWe got a request to reset your password. This link works for one hour and can be used once.\n\nIf you didn't ask for this, you can safely ignore this email.`, { label: "Choose a new password", url: `${env.appUrl}/reset-password/${token}` }));
  }
  redirect("/forgot-password?ok=reset_sent");
}

const resetSchema = z.object({ password: z.string().min(8).max(128), confirm: z.string() });

export async function resetPassword(token: string, formData: FormData) {
  const p = resetSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) redirect(`/reset-password/${token}?error=weak_password`);
  if (p.data.password !== p.data.confirm) redirect(`/reset-password/${token}?error=mismatch`);
  // Check first, so an invalid link never costs a password hash.
  if (!(await findValidToken(token)) || !(await consumeResetToken(token, hashPassword(p.data.password)))) redirect("/forgot-password?error=reset_invalid");
  redirect("/login?ok=password_reset");
}
