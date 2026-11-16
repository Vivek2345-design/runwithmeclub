import type { Event } from "@prisma/client";
import { db } from "./db";
import { env } from "./env";
import { layout, sendBatch, type Mail } from "./email";
import { fmtDateLong, fmtTime, inr } from "./format";
import { unsubUrl } from "./unsub";

/** Popups are only shown for events announced within this many days. */
export const POPUP_WINDOW_DAYS = 21;

type Recipient = { id: string; name: string };

export function eventAnnouncementMail(user: Recipient & { email: string }, e: Event): Mail {
  const url = `${env.appUrl}/events/${e.slug}`;
  const unsub = unsubUrl(user.id);
  const details = [
    `${fmtDateLong(e.startsAt)}, ${fmtTime(e.startsAt)} IST`,
    e.location,
    e.distanceKm ? `${e.distanceKm} km` : null,
    `Fee: ${inr(e.priceInr)}`,
    e.capacity ? `${e.capacity} places` : null,
  ].filter(Boolean).join("\n");
  const blurb = e.description.length > 280 ? `${e.description.slice(0, 277).trimEnd()}...` : e.description;
  const body = `Hi ${user.name.split(" ")[0]},\n\nWe've just added a new event to the club calendar.\n\n${e.title}\n${details}\n\n${blurb}`;
  const footer = `You're receiving this because you're a RunWithMeClub member. Unsubscribe from event emails: ${unsub}`;
  return {
    to: user.email,
    subject: `New event: ${e.title}`,
    text: `${body}\n\nView event and register: ${url}\n\n${footer}`,
    html: layout(`New event: ${e.title}`, body, { label: "View event and register", url }, footer),
    headers: { "List-Unsubscribe": `<${unsub}>` },
  };
}

/**
 * Announces a new event once: marks it as notified (which also drives the in-app popup), then emails every active
 * member who hasn't opted out, except the person who created it. Returns null if there was nothing to do, so calling
 * it twice, or for a draft, cancelled or past event, never sends anything.
 */
export async function announceEvent(eventId: string): Promise<{ recipients: number; sent: number; failed: number } | null> {
  // The conditional update is the lock: only one caller can flip notifiedAt from null.
  const claimed = await db.event.updateMany({
    where: { id: eventId, status: "PUBLISHED", notifiedAt: null, startsAt: { gt: new Date() } },
    data: { notifiedAt: new Date() },
  });
  if (claimed.count !== 1) return null;

  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  const recipients = await db.user.findMany({
    where: { status: "ACTIVE", emailEvents: true, ...(event.createdById ? { id: { not: event.createdById } } : {}) },
    select: { id: true, name: true, email: true },
    orderBy: { createdAt: "asc" },
  });
  const result = await sendBatch(recipients.map((u) => eventAnnouncementMail(u, event)));
  console.log(`[announce] "${event.title}": ${result.sent} sent, ${result.failed} failed of ${recipients.length}`);
  return { recipients: recipients.length, ...result };
}

/** Recently announced, still-upcoming events this member hasn't seen the popup for (never their own, newest first, max 3). */
export async function unseenNewEvents(userId: string, seenAt: Date) {
  const cutoff = new Date(Date.now() - POPUP_WINDOW_DAYS * 86400000);
  return db.event.findMany({
    where: {
      status: "PUBLISHED",
      startsAt: { gt: new Date() },
      AND: [{ notifiedAt: { gt: seenAt } }, { notifiedAt: { gte: cutoff } }],
      OR: [{ createdById: null }, { createdById: { not: userId } }],
    },
    orderBy: { notifiedAt: "desc" },
    take: 3,
  });
}
