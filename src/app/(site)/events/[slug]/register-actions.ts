"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { rateLimited } from "@/lib/auth";
import { clientIpFrom } from "@/lib/client-ip";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { entryEmail, entrySchemaFor, parseEventDob, registerEntry, rejoinEntry } from "@/lib/entries";
import { isEnabled } from "@/lib/flags";
import { isMinor } from "@/lib/guardian";

export type RegisterState = { errors: Record<string, string>; values: Record<string, string>; pay?: string } | null;

const KEEP = ["name", "email", "phone", "gender", "dateOfBirth", "emergencyName", "emergencyPhone", "addon", "waiver", "guardian"];

export async function registerForEvent(eventId: string, _prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const values = Object.fromEntries(KEEP.map((k) => [k, String(raw[k] ?? "")]));
  const fail = (errors: Record<string, string>) => ({ errors, values });
  if (raw.website) return fail({ _form: "Something went wrong." }); // honeypot

  const options = await db.event.findUnique({ where: { id: eventId }, select: { askDob: true, askEmergency: true, binaryGender: true, minAge: true } });
  if (!options) return fail({ _form: "Registration for this event is closed." });
  // An age limit can only be checked with a date of birth, so it is asked for even if that box is unticked.
  const parsed = entrySchemaFor({ ...options, askDob: options.askDob || Boolean(options.minAge) }).safeParse(raw);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return fail(errors);
  }
  const minor = Boolean(parsed.data.dateOfBirth) && isMinor(parseEventDob(parsed.data.dateOfBirth!)) && (await isEnabled("guardian_consent"));
  if (minor && raw.guardian !== "on") return fail({ guardian: "For anyone under 18, a parent or guardian must agree." });
  const ip = clientIpFrom(await headers());
  if (rateLimited(`entry:${ip}`, 15, 60 * 60 * 1000)) return fail({ _form: "Too many registrations from this connection. Please try again later." });

  const r = await registerEntry(eventId, { ...parsed.data, addon: raw.addon === "yes", waiverAccepted: raw.waiver === "on", guardianAgreed: minor });
  if (r.result === "waiver") return fail({ waiver: "Please accept the waiver to register." });
  if (r.result === "underage") return fail({ dateOfBirth: `You must be at least ${options.minAge} years old on the day of the event.` });
  if (r.result === "full") return fail({ _form: "Sorry, all slots are filled." });
  if (r.result === "closed") return fail({ _form: "Registration for this event is closed." });
  if (r.result === "duplicate") {
    // Never show someone else's registration: send the private link to the address on file instead.
    if (r.id && !rateLimited(`entrymail:${r.id}`, 2, 60 * 60 * 1000)) void entryEmail(r.id);
    return fail({ email: "This email is already registered. We've emailed your registration link to it." });
  }
  if (r.result !== "ok") return fail({ _form: "Something went wrong." });

  const e = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { slug: true, addonRequired: true } });
  // With online checkout, nothing is confirmed (or emailed) until the money arrives; the receipt is the confirmation.
  // The form emails whatever address is typed in, so each address gets only a few of these a day.
  if (!(e.addonRequired && env.paymentsEnabled) && !rateLimited(`mail-to:${parsed.data.email}`, 5, 24 * 60 * 60 * 1000)) void entryEmail(r.id);
  // Paid online: stay on the event page and let the form open the payment window over it.
  if (e.addonRequired && env.paymentsEnabled) return { errors: {}, values: Object.fromEntries(KEEP.map((k) => [k, String(raw[k] ?? "")])), pay: r.token };
  redirect(`/events/${e.slug}/registered/${r.token}?ok=${e.addonRequired ? "pay_to_confirm" : "registered"}`);
}

export async function cancelEntry(token: string) {
  const x = await db.eventEntry.findUnique({ where: { token }, include: { event: { select: { slug: true, startsAt: true } } } });
  if (!x) redirect("/events");
  if (x.event.startsAt > new Date()) await db.eventEntry.update({ where: { id: x.id }, data: { status: "CANCELLED" } });
  redirect(`/events/${x.event.slug}/registered/${token}?ok=entry_cancelled`);
}

export async function rejoin(token: string) {
  const r = await rejoinEntry(token);
  if (!r) redirect("/events");
  redirect(`/events/${r.slug}/registered/${token}?${r.result === "ok" ? "ok=registered" : `error=${r.result}`}`);
}
