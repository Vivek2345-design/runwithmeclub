// The member area is closed to a 16 or 17 year old until a parent or guardian has agreed.
import { redirect } from "next/navigation";
import { isEnabled } from "./flags";
import { guardianPending } from "./guardian";
import { requireUser } from "./session";

export async function awaitingGuardian(user: { role: string; dateOfBirth: Date | null; guardianStatus: string | null }) {
  return guardianPending(user) && (await isEnabled("guardian_consent", user));
}

/** Signed in, and not waiting for a parent or guardian. */
export async function requireMember(next?: string) {
  const user = await requireUser(next);
  if (await awaitingGuardian(user)) redirect("/guardian-pending");
  return user;
}
