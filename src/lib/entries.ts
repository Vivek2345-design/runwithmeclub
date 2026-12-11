// Open registration: sign-ups from an event's public form, with no account.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "./db";
import { env } from "./env";
import { mail, sendEmail } from "./email";
import { fmtDateLong, fmtTime, inr } from "./format";
import { fields } from "./member-fields";

export const GENDERS = ["Female", "Male", "Other", "Prefer not to say"] as const;

export const entrySchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  phone: fields.phone,
  gender: z.enum(GENDERS, { message: "Choose your gender." }),
  emergencyName: z.string().trim().min(2, "Enter your emergency contact's name.").max(80),
  emergencyPhone: z.string().trim().max(30).pipe(fields.phone),
});
export type EntryInput = z.infer<typeof entrySchema> & { addon: boolean; waiverAccepted: boolean };

type EventWindow = { openForm: boolean; status: string; startsAt: Date; registrationClosesAt: Date | null };

export function entriesOpen(e: EventWindow, now = new Date()): boolean {
  return e.openForm && e.status === "PUBLISHED" && e.startsAt > now && (!e.registrationClosesAt || e.registrationClosesAt >= now);
}

export type EntryResult = { result: "ok"; id: string; token: string } | { result: "closed" | "full" | "duplicate" | "waiver"; id?: string };

export async function registerEntry(eventId: string, d: EntryInput): Promise<EntryResult> {
  return db.$transaction(async (tx) => {
    // Lock the event row so two people can't take the last place at once.
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${eventId} FOR UPDATE`;
    const e = await tx.event.findUnique({ where: { id: eventId } });
    if (!e || !entriesOpen(e)) return { result: "closed" as const };
    if (e.waiver && !d.waiverAccepted) return { result: "waiver" as const };

    const existing = await tx.eventEntry.findUnique({ where: { eventId_email: { eventId, email: d.email } } });
    if (existing && existing.status === "CONFIRMED") return { result: "duplicate" as const, id: existing.id };
    if (e.capacity !== null && (await tx.eventEntry.count({ where: { eventId, status: "CONFIRMED" } })) >= e.capacity) return { result: "full" as const };

    const data = {
      name: d.name, email: d.email, phone: d.phone, gender: d.gender, emergencyName: d.emergencyName, emergencyPhone: d.emergencyPhone,
      addon: Boolean(e.addonLabel) && (d.addon || Boolean(existing?.addonPaid)), waiverAcceptedAt: e.waiver ? new Date() : null,
      status: "CONFIRMED", token: randomBytes(24).toString("base64url"),
    };
    const row = existing
      ? await tx.eventEntry.update({ where: { id: existing.id }, data })
      : await tx.eventEntry.create({ data: { ...data, eventId } });
    return { result: "ok" as const, id: row.id, token: row.token };
  });
}

/** The confirmation email carries the member's private link: that is how they pay later or cancel. */
export async function entryEmail(entryId: string) {
  const x = await db.eventEntry.findUnique({ where: { id: entryId }, include: { event: true } });
  if (!x) return false;
  const e = x.event;
  const url = `${env.appUrl}/events/${e.slug}/registered/${x.token}`;
  const addon = !x.addon ? "" : x.addonPaid ? `\n\n${e.addonLabel}: paid.` : `\n\n${e.addonLabel}: ${inr(e.addonPriceInr)}, not paid yet.${!env.paymentsEnabled && e.addonButtonId ? "\nPay from your registration page using the button below." : !env.paymentsEnabled && e.addonPaymentLink ? `\nPay here, using the same name and mobile number: ${e.addonPaymentLink}` : ""}`;
  const body = `Hi ${x.name.split(" ")[0]},\n\nYou're registered for ${e.title}.\n\n${fmtDateLong(e.startsAt)}, ${fmtTime(e.startsAt)} IST\n${e.location}${e.mapUrl ? `\nMap: ${e.mapUrl}` : ""}${addon}\n\nUse the button below to see your registration. Keep this link private.`;
  return sendEmail(mail(x.email, `Registered: ${e.title}`, body, { label: "View my registration", url }));
}
