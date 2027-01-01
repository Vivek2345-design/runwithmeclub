import type { Event } from "@prisma/client";
import { sendToMembers, type BulkPayload, type Outcome } from "./bulk";
import { db } from "./db";
import { env } from "./env";
import { layout, type Mail } from "./email";
import { fmtDateLong, fmtTime, inr } from "./format";
import { enqueue, runJobNow, type Handlers } from "./jobs";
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
  const footer = `You're receiving this because you're a RunWithMeClub member. Unsubscribe from club emails: ${unsub}`;
  return {
    to: user.email,
    subject: `New event: ${e.title}`,
    text: `${body}\n\nView event and register: ${url}\n\n${footer}`,
    html: layout(`New event: ${e.title}`, body, { label: "View event and register", url }, footer),
    headers: { "List-Unsubscribe": `<${unsub}>` },
  };
}

export const ANNOUNCE_JOB = "announce-event";
type AnnouncePayload = BulkPayload & { eventId: string };

async function deliver(payload: AnnouncePayload, job: { id: string }): Promise<Outcome> {
  const event = await db.event.findUnique({ where: { id: payload.eventId } });
  // Taken down, cancelled or over since it was queued: say nothing more about it.
  if (!event || event.status === "CANCELLED" || event.status === "DRAFT" || event.startsAt < new Date()) return { sent: payload.delivered ?? 0, failed: 0 };
  return sendToMembers(job, payload, async (ids) => {
    const members = await db.user.findMany({ where: { id: { in: ids }, status: "ACTIVE", emailEvents: true }, select: { id: true, name: true, email: true }, orderBy: { createdAt: "asc" } });
    return members.map((u) => eventAnnouncementMail(u, event));
  });
}

export const announceHandlers: Handlers = { [ANNOUNCE_JOB]: deliver };

/**
 * Announces a new event once: marks it as notified (which also drives the in-app popup), then emails every active
 * member who hasn't opted out, except the person who created it. The sending is queued, so a restart picks it up.
 * Returns null if there was nothing to do, so calling it twice, or for a draft, cancelled or past event, never sends
 * anything.
 */
export async function announceEvent(eventId: string): Promise<{ recipients: number; sent: number; failed: number } | null> {
  const queued = await db.$transaction(async (tx) => {
    // The conditional update is the lock: only one caller can flip notifiedAt from null.
    const claimed = await tx.event.updateMany({
      where: { id: eventId, status: "PUBLISHED", notifiedAt: null, startsAt: { gt: new Date() } },
      data: { notifiedAt: new Date() },
    });
    if (claimed.count !== 1) return null;
    const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
    const members = await tx.user.findMany({
      where: { status: "ACTIVE", emailEvents: true, ...(event.createdById ? { id: { not: event.createdById } } : {}) },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    const jobId = await enqueue(ANNOUNCE_JOB, { eventId, ids: members.map((m) => m.id) }, { tx });
    return { jobId: jobId!, recipients: members.length, title: event.title };
  });
  if (!queued) return null;
  const result = (await runJobNow<Outcome>(queued.jobId, announceHandlers)) ?? { sent: 0, failed: 0 };
  console.log(`[announce] "${queued.title}": ${result.sent} sent, ${result.failed} failed of ${queued.recipients}`);
  return { recipients: queued.recipients, ...result };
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
