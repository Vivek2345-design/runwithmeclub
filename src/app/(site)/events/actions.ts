"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ageProblem } from "@/lib/age";
import { db } from "@/lib/db";
import { cancelRegistration, register } from "@/lib/events";
import { hasPaidForEvent } from "@/lib/payments";
import { env } from "@/lib/env";
import { eventEmail } from "@/lib/notify";
import { needsStravaConnection } from "@/lib/strava-gate";
import { requireMember } from "@/lib/member-guard";
import { requireUser } from "@/lib/session";

async function slugFor(eventId: string) {
  return (await db.event.findUnique({ where: { id: eventId }, select: { slug: true } }))?.slug;
}

export async function rsvp(eventId: string, from: string) {
  const slug = await slugFor(eventId);
  const user = await requireMember(slug ? `/events/${slug}` : "/events");
  if (needsStravaConnection(user, env.requireStrava)) redirect("/connect-strava");
  const event = await db.event.findUnique({ where: { id: eventId }, select: { priceInr: true, minAge: true, startsAt: true } });
  const age = event && ageProblem(user.dateOfBirth, event);
  if (age) redirect(`/events/${slug}?error=${age}`);
  if (env.paymentsEnabled && event && event.priceInr > 0 && !(await hasPaidForEvent(user.id, eventId))) redirect(`/events/${slug}?error=payment_required`);
  const result = await register(eventId, user.id);
  if (result === "going" || result === "waitlist") void eventEmail(user.id, eventId, result);
  revalidatePath("/events");
  revalidatePath("/my-events");
  if (slug) revalidatePath(`/events/${slug}`);
  const back = z.enum(["event", "my"]).catch("event").parse(from) === "my" ? "/my-events" : `/events/${slug}`;
  redirect(`${back}?${result === "going" || result === "waitlist" ? "ok" : "error"}=${result === "not_found" ? "not_found" : result}`);
}

export async function cancelRsvp(eventId: string, from: string) {
  const user = await requireUser();
  const promoted = await cancelRegistration(eventId, user.id);
  for (const id of promoted) void eventEmail(id, eventId, "promoted");
  const slug = await slugFor(eventId);
  revalidatePath("/events");
  revalidatePath("/my-events");
  if (slug) revalidatePath(`/events/${slug}`);
  redirect(`${from === "my" ? "/my-events" : `/events/${slug}`}?ok=cancelled`);
}
