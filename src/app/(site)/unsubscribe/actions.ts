"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { verifyUnsubToken } from "@/lib/unsub";

export async function unsubscribeEvents(userId: string, token: string) {
  if (!verifyUnsubToken(userId, token)) redirect("/unsubscribe?error=invalid");
  await db.user.updateMany({ where: { id: userId }, data: { emailEvents: false } });
  redirect("/unsubscribe?done=1");
}
