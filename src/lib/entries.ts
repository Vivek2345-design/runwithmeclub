// Open registration: sign-ups from an event's public form, with no account.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { ageProblem } from "./age";
import { db } from "./db";
import { env } from "./env";
import { mail, sendEmail } from "./email";
import { fmtDateLong, fmtTime, inr } from "./format";
import { ageOn, fields } from "./member-fields";

export const GENDERS = ["Female", "Male", "Other", "Prefer not to say"] as const;

export type FormOptions = { askDob: boolean; askEmergency: boolean; binaryGender: boolean };

export const gendersFor = (o: { binaryGender: boolean }): readonly string[] => (o.binaryGender ? ["Male", "Female"] : GENDERS);

/** A real, past date for someone aged 3 to 100 (events are open to children brought by their families). */
export function parseEventDob(v: string, now = new Date()): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return null;
  const age = ageOn(d, now);
  return age >= 3 && age <= 100 ? d : null;
}

/** The fields an event's form requires. Questions that are switched off are ignored, not stored. */
export function entrySchemaFor(o: FormOptions) {
  const ignored = z.unknown().optional().transform(() => "");
  return z.object({
    name: z.string().trim().min(2, "Enter your full name.").max(80),
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
    phone: fields.phone,
    gender: z.string({ message: "Choose your gender." }).refine((v) => gendersFor(o).includes(v), "Choose your gender."),
    dateOfBirth: o.askDob ? z.string({ message: "Enter your date of birth." }).refine((v) => parseEventDob(v) !== null, "Enter a valid date of birth.") : ignored,
    emergencyName: o.askEmergency ? z.string({ message: "Enter your emergency contact's name." }).trim().min(2, "Enter your emergency contact's name.").max(80) : ignored,
    emergencyPhone: o.askEmergency ? z.string({ message: "Enter their number." }).trim().max(30).pipe(fields.phone) : ignored,
  });
}

export const entrySchema = entrySchemaFor({ askDob: false, askEmergency: true, binaryGender: false });
export type EntryInput = Omit<z.infer<typeof entrySchema>, "dateOfBirth"> & { dateOfBirth?: string; addon: boolean; waiverAccepted: boolean; guardianAgreed?: boolean };

type EventWindow = { openForm: boolean; status: string; startsAt: Date; registrationClosesAt: Date | null };

export function entriesOpen(e: EventWindow, now = new Date()): boolean {
  return e.openForm && e.status === "PUBLISHED" && e.startsAt > now && (!e.registrationClosesAt || e.registrationClosesAt >= now);
}

export type EntryResult = { result: "ok"; id: string; token: string } | { result: "closed" | "full" | "duplicate" | "waiver" | "underage"; id?: string };

export async function registerEntry(eventId: string, d: EntryInput): Promise<EntryResult> {
  return db.$transaction(async (tx) => {
    // Lock the event row so two people can't take the last place at once.
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${eventId} FOR UPDATE`;
    const e = await tx.event.findUnique({ where: { id: eventId } });
    if (!e || !entriesOpen(e)) return { result: "closed" as const };
    if (e.waiver && !d.waiverAccepted) return { result: "waiver" as const };
    if (ageProblem(d.dateOfBirth ? parseEventDob(d.dateOfBirth) : null, e)) return { result: "underage" as const };

    const existing = await tx.eventEntry.findUnique({ where: { eventId_email: { eventId, email: d.email } } });
    // An unpaid attempt at a paid event is not a registration, so the person can simply start again.
    const paidUp = existing && (!e.addonRequired || existing.addonPaid);
    if (existing && existing.status === "CONFIRMED" && paidUp) return { result: "duplicate" as const, id: existing.id };
    if (await slotsGone(tx, e)) return { result: "full" as const };
    // Knowing someone's email address is easy, so it proves nothing. A registration is changed, and its private
    // link shown, only when the mobile number matches too and no money is on it. Otherwise nothing changes and the
    // link goes to the address on file, whose owner can carry on from there.
    if (existing && (existing.addonPaid || existing.phone !== d.phone)) return { result: "duplicate" as const, id: existing.id };

    const data = {
      name: d.name, email: d.email, phone: d.phone, gender: d.gender, dateOfBirth: d.dateOfBirth ? parseEventDob(d.dateOfBirth) : null, emergencyName: d.emergencyName, emergencyPhone: d.emergencyPhone,
      addon: Boolean(e.addonLabel) && (e.addonRequired || d.addon), waiverAcceptedAt: e.waiver ? new Date() : null,
      guardianConsentAt: d.guardianAgreed ? new Date() : null,
      status: "CONFIRMED", token: randomBytes(24).toString("base64url"),
    };
    const row = existing
      ? await tx.eventEntry.update({ where: { id: existing.id }, data })
      : await tx.eventEntry.create({ data: { ...data, eventId } });
    return { result: "ok" as const, id: row.id, token: row.token };
  });
}

type Tx = Pick<typeof db, "eventEntry">;

/** True when the event has a limit and it is used up. With a compulsory fee, only paid sign-ups take a slot. */
async function slotsGone(tx: Tx, e: { id: string; capacity: number | null; addonRequired: boolean }) {
  return e.capacity !== null && (await tx.eventEntry.count({ where: { eventId: e.id, status: "CONFIRMED", ...(e.addonRequired ? { addonPaid: true } : {}) } })) >= e.capacity;
}

/** For whoever holds the private link: puts a cancelled registration back, if there is still room. */
export async function rejoinEntry(token: string): Promise<{ result: "ok" | "full" | "closed"; slug: string } | null> {
  return db.$transaction(async (tx) => {
    const x = await tx.eventEntry.findUnique({ where: { token }, select: { id: true, eventId: true, status: true } });
    if (!x) return null;
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${x.eventId} FOR UPDATE`;
    const e = await tx.event.findUniqueOrThrow({ where: { id: x.eventId } });
    if (x.status === "CONFIRMED") return { result: "ok" as const, slug: e.slug };
    if (!entriesOpen(e)) return { result: "closed" as const, slug: e.slug };
    if (await slotsGone(tx, e)) return { result: "full" as const, slug: e.slug };
    await tx.eventEntry.update({ where: { id: x.id }, data: { status: "CONFIRMED" } });
    return { result: "ok" as const, slug: e.slug };
  });
}

/** The confirmation email carries the member's private link: that is how they pay later or cancel. */
export async function entryEmail(entryId: string) {
  const x = await db.eventEntry.findUnique({ where: { id: entryId }, include: { event: true } });
  if (!x) return false;
  const e = x.event;
  const url = `${env.appUrl}/events/${e.slug}/registered/${x.token}`;
  const addon = !x.addon ? "" : x.addonPaid ? `\n\n${e.addonLabel}: paid.` : `\n\n${e.addonLabel}: ${inr(e.addonPriceInr)}, not paid yet.${!env.paymentsEnabled && e.addonButtonId ? "\nPay from your registration page using the button below." : !env.paymentsEnabled && e.addonPaymentLink ? `\nPay here, using the same name and mobile number: ${e.addonPaymentLink}` : ""}`;
  const cancelled = x.status !== "CONFIRMED";
  const unpaid = !cancelled && e.addonRequired && !x.addonPaid;
  const opening = cancelled ? `Your registration for ${e.title} is cancelled. You can register again from your registration page.` : unpaid ? `You're almost there. Your registration for ${e.title} is complete only once your payment is received.` : `You're registered for ${e.title}.`;
  const body = `Hi ${x.name.split(" ")[0]},\n\n${opening}\n\n${fmtDateLong(e.startsAt)}, ${fmtTime(e.startsAt)} IST\n${e.location}${e.mapUrl ? `\nMap: ${e.mapUrl}` : ""}${addon}\n\nUse the button below to see your registration. Keep this link private.`;
  return sendEmail(mail(x.email, `${cancelled ? "Cancelled" : unpaid ? "Payment pending" : "Registered"}: ${e.title}`, body, { label: "View my registration", url }));
}
