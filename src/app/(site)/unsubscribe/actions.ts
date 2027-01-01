"use server";

import { redirect } from "next/navigation";
import { recordConsent } from "@/lib/consent";
import { db } from "@/lib/db";
import { verifyUnsubToken } from "@/lib/unsub";

export async function unsubscribeEvents(userId: string, token: string) {
  if (!verifyUnsubToken(userId, token)) redirect("/unsubscribe?error=invalid");
  // Recorded only when it changes something, so opening the link twice does not add rows.
  const changed = await db.user.updateMany({ where: { id: userId, emailEvents: true }, data: { emailEvents: false } });
  if (changed.count) await recordConsent(userId, "EMAIL_UPDATES", false, "unsubscribe");
  redirect("/unsubscribe?done=1");
}
