"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getUser } from "@/lib/session";

/** Marks new-event popups up to `upTo` (the newest announcement the member was shown) as seen. */
export async function dismissNewEvents(upTo: string) {
  const user = await getUser();
  if (!user) return;
  const d = new Date(upTo);
  // Ignore garbage or future values so a crafted call can't hide announcements that haven't happened yet.
  if (Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 60_000 || d <= user.eventsSeenAt) return;
  await db.user.update({ where: { id: user.id }, data: { eventsSeenAt: d } });
  revalidatePath("/", "layout");
}
