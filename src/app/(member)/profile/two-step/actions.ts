"use server";

import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { rateLimited, verifyPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { beginEnrollment, cancelEnrollment, checkSecondStep, confirmEnrollment, disableTwoStep, replaceRecoveryCodes } from "@/lib/mfa";
import { securityNotice } from "@/lib/notify";
import { createSession, isStaff, requireUser } from "@/lib/session";

const PAGE = "/profile/two-step";
export type CodesState = { codes?: string[]; error?: string } | null;

const passwordOk = (user: { id: string; passwordHash: string | null }, formData: FormData) =>
  !rateLimited(`pw:${user.id}`, 6, 15 * 60 * 1000) && verifyPassword(String(formData.get("password") ?? ""), user.passwordHash);

export async function startTwoStep(formData: FormData) {
  const user = await requireUser(PAGE);
  // Asked for again, so that someone at an unlocked computer cannot lock the owner out with their own phone.
  if (!passwordOk(user, formData)) redirect(`${PAGE}?error=wrong_password`);
  await beginEnrollment(user.id);
  redirect(PAGE);
}

export async function cancelTwoStep() {
  const user = await requireUser(PAGE);
  await cancelEnrollment(user.id);
  redirect(PAGE);
}

export async function confirmTwoStep(_prev: CodesState, formData: FormData): Promise<CodesState> {
  const user = await requireUser(PAGE);
  if (rateLimited(`2fa-setup:${user.id}`, 10, 15 * 60 * 1000)) return { error: "Too many attempts. Please wait a few minutes." };
  const codes = await confirmEnrollment(user.id, String(formData.get("code") ?? "").slice(0, 10));
  if (!codes) return { error: "That code isn't right. Codes change every 30 seconds, so try the current one." };
  // Every other device has to sign in again, this time with a code.
  await db.$transaction([db.user.update({ where: { id: user.id }, data: { sessionEpoch: { increment: 1 } } }), db.session.deleteMany({ where: { userId: user.id } })]);
  await createSession(user.id);
  if (isStaff(user)) await audit(user, "two_step.on", { type: "user", id: user.id });
  void securityNotice(user, "two-step sign-in switched on");
  return { codes };
}

export async function newRecoveryCodes(_prev: CodesState, formData: FormData): Promise<CodesState> {
  const user = await requireUser(PAGE);
  if (!passwordOk(user, formData)) return { error: "Your password didn't match." };
  const codes = await replaceRecoveryCodes(user.id);
  if (!codes.length) return { error: "Two-step sign-in is not switched on." };
  if (isStaff(user)) await audit(user, "two_step.new_codes", { type: "user", id: user.id });
  return { codes };
}

export async function turnOffTwoStep(formData: FormData) {
  const user = await requireUser(PAGE);
  if (env.requireStaffTwoStep && isStaff(user)) redirect(`${PAGE}?error=two_step_required`);
  if (!passwordOk(user, formData)) redirect(`${PAGE}?error=wrong_password`);
  if (!(await checkSecondStep(user.id, String(formData.get("code") ?? "").slice(0, 20)))) redirect(`${PAGE}?error=bad_code`);
  await disableTwoStep(user.id);
  if (isStaff(user)) await audit(user, "two_step.off", { type: "user", id: user.id });
  void securityNotice(user, "two-step sign-in switched off");
  redirect(`${PAGE}?ok=two_step_off`);
}
