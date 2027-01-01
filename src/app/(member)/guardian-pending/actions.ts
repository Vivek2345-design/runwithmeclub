"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { rateLimited } from "@/lib/auth";
import { askGuardian } from "@/lib/guardian";
import { requireUser } from "@/lib/session";

const who = z.object({ guardianName: z.string().trim().min(2).max(80), guardianEmail: z.string().trim().toLowerCase().email().max(254) });

/** Sends (or sends again) the consent email. Used while waiting and from the profile. */
export async function sendGuardianRequest(from: "/profile" | "/guardian-pending", formData: FormData) {
  const page = from === "/profile" ? "/profile" : "/guardian-pending";
  const user = await requireUser(page);
  const p = who.safeParse(Object.fromEntries(formData));
  if (!p.success || p.data.guardianEmail === user.email) redirect(`${page}?error=guardian_invalid`);
  // Each one is an email to an address the member typed, so only a few a day.
  if (rateLimited(`guardian-mail:${user.id}`, 5, 24 * 60 * 60 * 1000)) redirect(`${page}?error=too_many`);
  const sent = await askGuardian(user.id, { name: p.data.guardianName, email: p.data.guardianEmail });
  redirect(sent ? `${page}?ok=guardian_asked` : `${page}?error=guardian_not_sent`);
}
