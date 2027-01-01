"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { hashPassword, rateLimited, verifyPassword } from "@/lib/auth";
import { recordConsent } from "@/lib/consent";
import { fields } from "@/lib/member-fields";
import { decrypt } from "@/lib/crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { request } from "@/lib/http";
import { securityNotice } from "@/lib/notify";
import { createSession, destroySession, isStaff, requireUser } from "@/lib/session";
import { needsStravaConnection } from "@/lib/strava-gate";
import { recomputeLoads } from "@/lib/sync";

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

// Legacy members may have blanks; when a value is given it must be valid.
const blankOk = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: blankOk(fields.phone),
  address: blankOk(fields.address),
  city: blankOk(fields.city),
  state: blankOk(fields.state),
  pincode: blankOk(fields.pincode),
  tshirtSize: blankOk(fields.tshirtSize),
  bio: opt(500),
  emergencyContact: opt(120),
});

export async function updateProfile(formData: FormData) {
  const user = await requireUser("/profile");
  const p = profileSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) redirect("/profile?error=invalid");
  const d = p.data;
  const emailEvents = formData.get("emailEvents") === "on";
  if (emailEvents !== user.emailEvents) await recordConsent(user.id, "EMAIL_UPDATES", emailEvents, "profile");
  await db.user.update({ where: { id: user.id }, data: { ...d, emailEvents, phone: d.phone ?? null, address: d.address ?? null, city: d.city ?? null, state: d.state ?? null, pincode: d.pincode ?? null, tshirtSize: d.tshirtSize ?? null } });
  revalidatePath("/", "layout");
  redirect("/profile?ok=saved");
}

const optionalInt = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(min).max(max).nullable());
const trainingSchema = z.object({ maxHr: optionalInt(120, 230), restHr: optionalInt(30, 100), ftp: optionalInt(50, 600) });

export async function updateTraining(formData: FormData) {
  const user = await requireUser("/profile");
  const p = trainingSchema.safeParse(Object.fromEntries(formData));
  if (!p.success || (p.data.maxHr && p.data.restHr && p.data.restHr >= p.data.maxHr)) redirect("/profile?error=invalid");
  await db.user.update({ where: { id: user.id }, data: p.data });
  await recomputeLoads(user.id);
  revalidatePath("/", "layout");
  redirect("/profile?ok=saved");
}

export async function changePassword(formData: FormData) {
  const user = await requireUser("/profile");
  if (rateLimited(`pw:${user.id}`, 6, 15 * 60 * 1000)) redirect("/profile?error=too_many");
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (next.length < 8 || next.length > 128) redirect("/profile?error=weak_password");
  if (next !== confirm) redirect("/profile?error=mismatch");
  if (!verifyPassword(current, user.passwordHash)) redirect("/profile?error=wrong_password");
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { passwordHash: hashPassword(next), sessionEpoch: { increment: 1 } } }),
    db.session.deleteMany({ where: { userId: user.id } }),
  ]);
  await createSession(user.id); // every other device is signed out; this one stays signed in
  if (isStaff(user)) await audit(user, "password.changed", { type: "user", id: user.id });
  void securityNotice(user, "password changed");
  redirect("/profile?ok=password_changed");
}

export async function disconnectStrava() {
  const user = await requireUser("/profile");
  // A member who disconnects would be locked out of the member area, so it isn't allowed while Strava is mandatory.
  if (needsStravaConnection({ role: user.role, stravaId: null }, env.requireStrava)) redirect("/profile?error=strava_required");
  if (user.stravaAccessToken && user.stravaTokenExpiresAt && user.stravaTokenExpiresAt > new Date()) {
    try {
      await request("https://www.strava.com/oauth/deauthorize", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ access_token: decrypt(user.stravaAccessToken) }) });
    } catch {}
  }
  await db.user.update({ where: { id: user.id }, data: { stravaId: null, stravaAccessToken: null, stravaRefreshToken: null, stravaTokenExpiresAt: null, syncStatus: "IDLE" } });
  revalidatePath("/profile");
  redirect("/profile?ok=disconnected");
}

export async function deleteAccount(formData: FormData) {
  const user = await requireUser("/profile");
  if (rateLimited(`pw:${user.id}`, 6, 15 * 60 * 1000)) redirect("/profile?error=too_many");
  if (!verifyPassword(String(formData.get("password") ?? ""), user.passwordHash)) redirect("/profile?error=wrong_password");
  if (user.role === "ADMIN" && (await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })) <= 1) redirect("/profile?error=last_admin");
  if (isStaff(user)) await audit(user, "account.deleted_own", { type: "user", id: user.id });
  await db.user.delete({ where: { id: user.id } });
  await db.emailOutbox.deleteMany({ where: { to: user.email } }); // queued mail holds their address
  await destroySession();
  redirect("/");
}

export async function updatePrivacy(formData: FormData) {
  const user = await requireUser("/profile");
  await db.user.update({ where: { id: user.id }, data: { showOnBoards: formData.get("showOnBoards") === "on" } });
  revalidatePath("/", "layout");
  redirect("/profile?ok=saved");
}

export async function signOutDevice(sessionId: string) {
  const user = await requireUser("/profile");
  await db.session.deleteMany({ where: { id: sessionId, userId: user.id } });
  redirect("/profile?ok=device_signed_out");
}

export async function signOutOtherDevices() {
  const user = await requireUser("/profile");
  // The session number also moves on, which ends sign-ins from before devices were listed.
  await db.$transaction([db.user.update({ where: { id: user.id }, data: { sessionEpoch: { increment: 1 } } }), db.session.deleteMany({ where: { userId: user.id } })]);
  await createSession(user.id);
  redirect("/profile?ok=devices_signed_out");
}
