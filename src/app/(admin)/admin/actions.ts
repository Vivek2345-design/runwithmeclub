"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { generateTempPassword, hashPassword } from "@/lib/auth";
import { blockSender } from "@/lib/spam";
import { sendReport } from "@/lib/daily-report";
import { dayKey } from "@/lib/metrics";
import { db } from "@/lib/db";
import { promoteWaitlistIds } from "@/lib/events";
import { announceEvent } from "@/lib/announce";
import { settlePhonepe } from "@/lib/payments";
import { paymentEmail } from "@/lib/receipts";
import { eventEmail } from "@/lib/notify";
import { parseIstInput, slugify } from "@/lib/format";
import { safeHttpUrl } from "@/lib/url";
import { createSession, requireAdmin, requirePermission } from "@/lib/session";
import { disableTwoStep } from "@/lib/mfa";
import { securityNotice } from "@/lib/notify";
import { ROLES } from "@/lib/permissions";

const IST = "+05:30";
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const optNum = (min: number, max: number) => z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(min).max(max).nullable());

// ---------- Members ----------

const memberSchema = z.object({
  groupId: optText(40),
  adminNotes: optText(2000),
  role: z.enum(ROLES).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  plan: z.enum(["FREE", "MEMBER", "ELITE"]).optional(),
  membershipUntil: optText(10),
});

export async function updateMember(id: string, formData: FormData) {
  const staff = await requirePermission("members.edit");
  const p = memberSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) redirect(`/admin/members/${id}?error=invalid`);
  const d = p.data;
  const data: Record<string, unknown> = { groupId: d.groupId, adminNotes: d.adminNotes };

  // Role, status and plan changes are admin-only.
  if (staff.role === "ADMIN") {
    if (id === staff.id && ((d.role && d.role !== "ADMIN") || d.status === "SUSPENDED")) redirect(`/admin/members/${id}?error=self`);
    if (d.role) data.role = d.role;
    if (d.status) data.status = d.status;
    if (d.plan) data.plan = d.plan;
    data.membershipUntil = d.membershipUntil ? new Date(`${d.membershipUntil}T23:59:59${IST}`) : null;
    if (Number.isNaN((data.membershipUntil as Date | null)?.getTime?.())) redirect(`/admin/members/${id}?error=invalid`);
    if ((d.role && d.role !== "ADMIN") || d.status === "SUSPENDED") {
      const target = await db.user.findUnique({ where: { id } });
      if (target?.role === "ADMIN" && (await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })) <= 1) redirect(`/admin/members/${id}?error=last_admin`);
    }
  }
  const before = await db.user.findUnique({ where: { id }, select: { role: true, status: true, plan: true } });
  await db.user.update({ where: { id }, data });
  // Names the fields that matter for access and money, with old and new values; not the notes themselves.
  const changed = (["role", "status", "plan"] as const).filter((k) => data[k] !== undefined && data[k] !== before?.[k]).map((k) => `${k} ${before?.[k]} to ${data[k]}`);
  await audit(staff, "member.updated", { type: "user", id }, changed.join(", ") || "group, notes or end date");
  revalidatePath("/admin", "layout");
  redirect(`/admin/members/${id}?ok=saved`);
}

export type ResetState = { password?: string; error?: string } | null;

export async function resetMemberPassword(id: string, _prev: ResetState): Promise<ResetState> {
  const admin = await requireAdmin();
  const target = await db.user.findUnique({ where: { id } });
  if (!target) return { error: "Member not found." };
  const password = generateTempPassword();
  await db.$transaction([
    db.user.update({ where: { id }, data: { passwordHash: hashPassword(password), sessionEpoch: { increment: 1 } } }),
    db.session.deleteMany({ where: { userId: id } }),
  ]);
  if (id === admin.id) await createSession(admin.id);
  await audit(admin, "member.password_reset", { type: "user", id });
  return { password };
}

/** For someone who has lost their phone and recovery codes. Signs them out everywhere. */
export async function resetMemberTwoStep(id: string) {
  const admin = await requireAdmin();
  if (id === admin.id) redirect(`/admin/members/${id}?error=self`); // their own is managed from Profile, with a code
  const target = await db.user.findUnique({ where: { id }, select: { name: true, email: true, totpEnabledAt: true } });
  if (!target?.totpEnabledAt) redirect(`/admin/members/${id}?error=not_found`);
  await disableTwoStep(id);
  await db.$transaction([db.user.update({ where: { id }, data: { sessionEpoch: { increment: 1 } } }), db.session.deleteMany({ where: { userId: id } })]);
  await audit(admin, "member.two_step_reset", { type: "user", id });
  void securityNotice(target, "two-step sign-in switched off");
  redirect(`/admin/members/${id}?ok=two_step_off`);
}

export async function deleteMember(id: string) {
  const admin = await requireAdmin();
  if (id === admin.id) redirect(`/admin/members/${id}?error=self`);
  const target = await db.user.findUnique({ where: { id } });
  if (target?.role === "ADMIN" && (await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })) <= 1) redirect(`/admin/members/${id}?error=last_admin`);
  await db.user.delete({ where: { id } });
  if (target) await db.emailOutbox.deleteMany({ where: { to: target.email } }); // queued mail holds their address
  await audit(admin, "member.deleted", { type: "user", id });
  revalidatePath("/admin", "layout");
  redirect("/admin/members?ok=deleted");
}

// ---------- Events ----------

const eventSchema = z.object({
  title: z.string().trim().min(3).max(120),
  type: z.enum(["GROUP_RUN", "RACE", "WORKSHOP", "SOCIAL"]),
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED", "CANCELLED"]),
  startsAt: z.string(),
  endsAt: z.string().optional(),
  location: z.string().trim().min(2).max(200),
  distanceKm: optNum(0, 1000),
  capacity: optNum(1, 100000),
  priceInr: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().int().min(0).max(1000000)),
  registrationUrl: z.string().trim().max(500).optional(),
  registrationClosesAt: z.string().optional(),
  addonLabel: optText(120),
  addonPriceInr: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().int().min(0).max(100000)),
  waiver: optText(3000),
  categoryLabel: optText(80),
  minAge: z.union([z.literal(""), z.coerce.number().int().min(1).max(100)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  // A file shipped with the site (/banners/...) or a public https image.
  bannerUrl: z.string().trim().max(500).regex(/^($|\/banners\/[\w.-]+$|https:\/\/\S+$)/, "Use an https:// image link.").optional().transform((v) => v || null),
  addonPaymentLink: z.string().trim().max(500).optional(),
  // Only the id is accepted (never pasted HTML); the page builds Razorpay's script tag itself.
  addonButtonId: z.string().trim().regex(/^(pl_[A-Za-z0-9]{6,30})?$/).optional(),
  mapUrl: z.string().trim().max(500).optional(),
  hue: z.preprocess((v) => Number(v), z.number().int().min(0).max(360)),
  description: z.string().trim().min(10).max(5000),
});

function parseEvent(formData: FormData) {
  const p = eventSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return null;
  const startsAt = parseIstInput(p.data.startsAt);
  const endsAt = p.data.endsAt ? parseIstInput(p.data.endsAt) : null;
  if (!startsAt || (p.data.endsAt && !endsAt) || (endsAt && endsAt <= startsAt)) return null;
  // A pasted link must be a real http(s) address; anything else (javascript:, data:, a typo) is rejected, not saved.
  const registrationUrl = p.data.registrationUrl ? safeHttpUrl(p.data.registrationUrl) : null;
  if (p.data.registrationUrl && !registrationUrl) return null;
  const mapUrl = p.data.mapUrl ? safeHttpUrl(p.data.mapUrl) : null;
  if (p.data.mapUrl && !mapUrl) return null;
  const addonPaymentLink = p.data.addonPaymentLink ? safeHttpUrl(p.data.addonPaymentLink) : null;
  if (p.data.addonPaymentLink && !addonPaymentLink) return null;
  const registrationClosesAt = p.data.registrationClosesAt ? parseIstInput(p.data.registrationClosesAt) : null;
  if (p.data.registrationClosesAt && !registrationClosesAt) return null;
  const openForm = formData.get("openForm") === "on";
  const flags = Object.fromEntries((["askDob", "askEmergency", "binaryGender", "addonRequired"] as const).map((k) => [k, formData.get(k) === "on"])) as Record<"askDob" | "askEmergency" | "binaryGender" | "addonRequired", boolean>;
  return { ...p.data, ...flags, addonButtonId: p.data.addonButtonId || null, addonPaymentLink, mapUrl, registrationClosesAt, openForm, registrationUrl, startsAt, endsAt, distanceKm: p.data.distanceKm ?? null, capacity: p.data.capacity === null ? null : Math.round(p.data.capacity) };
}

export async function createEvent(formData: FormData) {
  const staff = await requirePermission("events");
  const d = parseEvent(formData);
  if (!d) redirect("/admin/events/new?error=invalid");
  let slug = slugify(d.title);
  if (await db.event.findUnique({ where: { slug } })) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  const e = await db.event.create({ data: { ...d, slug, createdById: staff.id } });
  await audit(staff, "event.created", { type: "event", id: e.id }, `${e.title} (${e.status})`);
  // "Notify all members" emails everyone who hasn't opted out and shows them a popup. Only for published, upcoming events.
  const notify = formData.get("notify") === "on" && e.status === "PUBLISHED" && e.startsAt > new Date();
  if (notify) void announceEvent(e.id);
  revalidatePath("/events");
  revalidatePath("/");
  redirect(`/admin/events/${e.id}?ok=${notify ? "notified" : "created"}`);
}

export async function updateEvent(id: string, formData: FormData) {
  const staff = await requirePermission("events");
  const d = parseEvent(formData);
  if (!d) redirect(`/admin/events/${id}?error=invalid`);
  await db.event.update({ where: { id }, data: d });
  await audit(staff, "event.updated", { type: "event", id }, `${d.title} (${d.status})`);
  for (const uid of await promoteWaitlistIds(id)) void eventEmail(uid, id, "promoted"); // a larger capacity may free places
  // Publishing a draft (or ticking the box on a not-yet-announced event) announces it once; announceEvent ignores repeats.
  const notify = formData.get("notify") === "on" && d.status === "PUBLISHED" && d.startsAt > new Date();
  if (notify) void announceEvent(id);
  revalidatePath("/events");
  revalidatePath("/");
  redirect(`/admin/events/${id}?ok=${notify ? "notified" : "updated"}`);
}

/** The one-click switch on an event's page: shut registration (the event stays on the website) or open it again. */
export async function setRegistration(id: string, open: boolean) {
  const staff = await requirePermission("events");
  // A cancelled event stays cancelled: this only moves between the other states.
  await db.event.updateMany({ where: { id, status: { not: "CANCELLED" } }, data: { status: open ? "PUBLISHED" : "CLOSED" } });
  await audit(staff, open ? "event.registration_opened" : "event.registration_closed", { type: "event", id });
  revalidatePath("/events");
  revalidatePath("/");
  redirect(`/admin/events/${id}?ok=${open ? "reg_opened" : "reg_closed"}`);
}

export async function deleteEvent(id: string) {
  const staff = await requirePermission("events");
  const gone = await db.event.delete({ where: { id } });
  await audit(staff, "event.deleted", { type: "event", id }, gone.title);
  revalidatePath("/events");
  revalidatePath("/");
  redirect("/admin/events?ok=deleted");
}

export async function toggleCheckIn(regId: string, eventId: string) {
  const staff = await requirePermission("events");
  const r = await db.registration.findUnique({ where: { id: regId } });
  if (!r || r.eventId !== eventId || r.status !== "GOING") return;
  await db.registration.update({ where: { id: regId }, data: { checkedInAt: r.checkedInAt ? null : new Date() } });
  await audit(staff, r.checkedInAt ? "registration.check_in_undone" : "registration.checked_in", { type: "registration", id: regId });
  revalidatePath(`/admin/events/${eventId}`);
}

export async function removeRegistration(regId: string, eventId: string) {
  const staff = await requirePermission("events");
  const r = await db.registration.findUnique({ where: { id: regId } });
  if (!r || r.eventId !== eventId) return;
  await db.registration.update({ where: { id: regId }, data: { status: "CANCELLED", checkedInAt: null } });
  await audit(staff, "registration.removed", { type: "registration", id: regId });
  if (r.status === "GOING") for (const uid of await promoteWaitlistIds(eventId)) void eventEmail(uid, eventId, "promoted");
  revalidatePath(`/admin/events/${eventId}`);
}

// ---------- Training plans ----------

const workoutSchema = z.object({
  target: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().trim().min(1).max(120),
  sportType: z.enum(["Run", "Ride", "Swim", "Walk", "Workout"]),
  description: optText(2000),
  plannedDistance: optNum(0, 1000),
  plannedMinutes: optNum(0, 1440),
});

/** target = "all" | "group:<id>" | "user:<id>" */
export async function assignWorkout(formData: FormData) {
  const staff = await requirePermission("training");
  const p = workoutSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) redirect("/admin/workouts?error=invalid");
  const w = p.data;
  const [kind, tid] = w.target.split(":");
  const where =
    w.target === "all" ? { status: "ACTIVE" } : kind === "group" ? { status: "ACTIVE", groupId: tid } : kind === "user" ? { id: tid, status: "ACTIVE" } : null;
  if (!where) redirect("/admin/workouts?error=invalid");
  const users = await db.user.findMany({ where, select: { id: true } });
  if (users.length === 0) redirect("/admin/workouts?error=not_found");
  await db.workout.createMany({
    data: users.map((u) => ({
      userId: u.id, authorId: staff.id, date: new Date(`${w.date}T00:00:00${IST}`), title: w.title, sportType: w.sportType,
      description: w.description, plannedDistance: w.plannedDistance ? w.plannedDistance * 1000 : null, plannedMinutes: w.plannedMinutes ? Math.round(w.plannedMinutes) : null,
    })),
  });
  await audit(staff, "workout.assigned", { type: "workout" }, `${w.title} to ${users.length} member(s)`);
  revalidatePath("/admin/workouts");
  redirect(`/admin/workouts?ok=created`);
}

export async function deleteWorkout(id: string) {
  const staff = await requirePermission("training");
  await db.workout.deleteMany({ where: { id } });
  await audit(staff, "workout.deleted", { type: "workout", id });
  revalidatePath("/admin/workouts");
  revalidatePath("/admin/members", "layout");
}

// ---------- Groups ----------

const groupSchema = z.object({ name: z.string().trim().min(2).max(50), description: optText(300), paceLabel: optText(40), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).catch("#F2541B") });

export async function createGroup(formData: FormData) {
  const staff = await requirePermission("training");
  const p = groupSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) redirect("/admin/groups?error=invalid");
  if (await db.group.findUnique({ where: { name: p.data.name } })) redirect("/admin/groups?error=invalid");
  await db.group.create({ data: p.data });
  await audit(staff, "group.created", { type: "group" }, p.data.name);
  revalidatePath("/admin/groups");
  redirect("/admin/groups?ok=created");
}

export async function deleteGroup(id: string) {
  const staff = await requirePermission("training");
  const gone = await db.group.delete({ where: { id } });
  await audit(staff, "group.deleted", { type: "group", id }, gone.name);
  revalidatePath("/admin", "layout");
  redirect("/admin/groups?ok=deleted");
}

// ---------- Challenges ----------

const challengeSchema = z.object({
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(5).max(1000),
  metric: z.enum(["DISTANCE", "ELEVATION", "ACTIVITIES", "TIME"]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  clubTarget: optNum(1, 10000000),
});

export async function createChallenge(formData: FormData) {
  const staff = await requirePermission("community");
  const p = challengeSchema.safeParse(Object.fromEntries(formData));
  if (!p.success || p.data.endDate < p.data.startDate) redirect("/admin/challenges?error=invalid");
  const { startDate, endDate, ...rest } = p.data;
  await db.challenge.create({ data: { ...rest, startDate: new Date(`${startDate}T00:00:00${IST}`), endDate: new Date(`${endDate}T23:59:59${IST}`) } });
  await audit(staff, "challenge.created", { type: "challenge" }, rest.title);
  revalidatePath("/admin/challenges");
  redirect("/admin/challenges?ok=created");
}

export async function deleteChallenge(id: string) {
  const staff = await requirePermission("community");
  const gone = await db.challenge.delete({ where: { id } });
  await audit(staff, "challenge.deleted", { type: "challenge", id }, gone.title);
  revalidatePath("/admin/challenges");
  redirect("/admin/challenges?ok=deleted");
}

// ---------- Announcements ----------

const announcementSchema = z.object({ title: z.string().trim().min(3).max(120), body: z.string().trim().min(5).max(5000), pinned: z.string().optional(), isPublic: z.string().optional() });

export async function createAnnouncement(formData: FormData) {
  const staff = await requirePermission("community");
  const p = announcementSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) redirect("/admin/announcements?error=invalid");
  await db.announcement.create({ data: { title: p.data.title, body: p.data.body, pinned: p.data.pinned === "on", isPublic: p.data.isPublic === "on", authorId: staff.id } });
  await audit(staff, "announcement.published", { type: "announcement" }, p.data.title);
  revalidatePath("/", "layout");
  redirect("/admin/announcements?ok=published");
}

export async function togglePin(id: string) {
  const staff = await requirePermission("community");
  const a = await db.announcement.findUnique({ where: { id } });
  if (a) await db.announcement.update({ where: { id }, data: { pinned: !a.pinned } });
  if (a) await audit(staff, a.pinned ? "announcement.unpinned" : "announcement.pinned", { type: "announcement", id }, a.title);
  revalidatePath("/", "layout");
}

export async function deleteAnnouncement(id: string) {
  const staff = await requirePermission("community");
  const gone = await db.announcement.delete({ where: { id } });
  await audit(staff, "announcement.deleted", { type: "announcement", id }, gone.title);
  revalidatePath("/", "layout");
  redirect("/admin/announcements?ok=deleted");
}

// ---------- Messages ----------

export async function setMessageStatus(id: string, status: string) {
  const staff = await requirePermission("inbox");
  const s = z.enum(["NEW", "READ", "ARCHIVED"]).parse(status);
  await db.contactMessage.update({ where: { id }, data: { status: s } });
  await audit(staff, "message.status", { type: "message", id }, s);
  revalidatePath("/admin", "layout");
}

export async function deleteMessage(id: string) {
  const staff = await requirePermission("inbox");
  await db.contactMessage.delete({ where: { id } });
  await audit(staff, "message.deleted", { type: "message", id });
  revalidatePath("/admin", "layout");
}

/** Empties one view (the inbox or the archive), including messages beyond those shown on screen. */
export async function deleteAllMessages(view: "inbox" | "archived") {
  const staff = await requirePermission("inbox");
  const { count } = await db.contactMessage.deleteMany({ where: { status: view === "archived" ? "ARCHIVED" : { not: "ARCHIVED" } } });
  await audit(staff, "message.deleted_all", { type: "message" }, `${count} from the ${view}`);
  revalidatePath("/admin", "layout");
}

export async function blockMessageSender(id: string) {
  const staff = await requirePermission("inbox");
  const m = await db.contactMessage.findUnique({ where: { id } });
  if (!m) return;
  await blockSender(m.email);
  await audit(staff, "sender.blocked", { type: "message", id });
  revalidatePath("/admin", "layout");
}

export async function unblockSender(value: string) {
  const staff = await requirePermission("inbox");
  await db.blockedSender.deleteMany({ where: { value } });
  await audit(staff, "sender.unblocked", { type: "sender" });
  revalidatePath("/admin/messages");
}

/** Today's numbers so far, on demand. */
export async function sendReportNow() {
  const staff = await requirePermission("events");
  const result = await sendReport(dayKey(new Date()));
  await audit(staff, "report.sent", { type: "report" }, result);
  redirect(`/admin/events?${result === "sent" ? "ok=report_sent" : `error=report_${result}`}`);
}

export async function toggleAddonPaid(entryId: string) {
  const staff = await requirePermission("payments.manage");
  const x = await db.eventEntry.findUnique({ where: { id: entryId } });
  if (!x) return;
  await db.eventEntry.update({ where: { id: x.id }, data: { addonPaid: !x.addonPaid, addon: x.addon || !x.addonPaid } });
  await audit(staff, x.addonPaid ? "entry.marked_unpaid" : "entry.marked_paid", { type: "entry", id: x.id });
  revalidatePath(`/admin/events/${x.eventId}`);
}

export async function cancelEntryAsStaff(entryId: string) {
  const staff = await requirePermission("events");
  const x = await db.eventEntry.update({ where: { id: entryId }, data: { status: "CANCELLED" } });
  await audit(staff, "entry.cancelled", { type: "entry", id: entryId });
  revalidatePath(`/admin/events/${x.eventId}`);
}

export async function recheckPayment(orderId: string) {
  const staff = await requirePermission("payments.manage");
  await audit(staff, "payment.rechecked", { type: "payment", id: orderId.slice(0, 60) });
  try {
    const r = await settlePhonepe(orderId);
    if ((r.result === "paid" || r.result === "needs_refund") && r.paymentRowId) void paymentEmail(r.paymentRowId);
  } catch (e) {
    console.error("[payments] status check failed", e);
    redirect("/admin/payments?error=error");
  }
  revalidatePath("/admin/payments");
  redirect("/admin/payments?ok=payment_checked");
}

// ---------- Emails that could not be sent ----------

export async function retryEmail(id: string) {
  const staff = await requirePermission("email");
  await db.emailOutbox.updateMany({ where: { id, status: "DEAD" }, data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date() } });
  await audit(staff, "email.retried", { type: "email", id });
  revalidatePath("/admin/email");
}

export async function discardEmail(id: string) {
  const staff = await requirePermission("email");
  await db.emailOutbox.deleteMany({ where: { id, status: { in: ["DEAD", "PENDING"] } } });
  await audit(staff, "email.discarded", { type: "email", id });
  revalidatePath("/admin/email");
}
