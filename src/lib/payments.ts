import { randomBytes } from "node:crypto";
import { PLANS, type PlanKey } from "./brand";
import { db } from "./db";
import { env } from "./env";
import { registerWith } from "./events";
import { createPhonepePayment, phonepeStatus } from "./phonepe";
import { capturePayment, createOrder, fetchPayment, verifyCheckoutSignature } from "./razorpay";
import { RUNNING_STATUSES } from "./event-status";

export type Purchase = { kind: "EVENT"; eventId: string } | { kind: "MEMBERSHIP"; plan: "MEMBER" | "ELITE" };

// Razorpay opens a window on our page; PhonePe sends the payer to its own page and back.
export type Checkout =
  | { gateway: "RAZORPAY"; keyId: string; orderId: string; amount: number; description: string }
  | { gateway: "PHONEPE"; orderId: string; redirectUrl: string };

type OrderRow = { userId?: string; kind: string; eventId?: string | null; entryId?: string; plan?: string | null; description: string; amountPaise: number };

/** Opens an order with whichever gateway is configured and records it. */
async function openOrder(row: OrderRow): Promise<Checkout> {
  if (env.paymentGateway === "PHONEPE") {
    // Our own unguessable id: it is also how the payer is recognised when PhonePe sends them back.
    const orderId = `rwmc_${randomBytes(18).toString("base64url")}`;
    // Recorded first, so the payment can be matched even if the reply from PhonePe is lost.
    await db.payment.create({ data: { ...row, gateway: "PHONEPE", gatewayOrderId: orderId } });
    const r = await createPhonepePayment(orderId, row.amountPaise, `${env.appUrl}/payments/return?o=${orderId}`);
    return { gateway: "PHONEPE", orderId, redirectUrl: r.redirectUrl };
  }
  const order = await createOrder(row.amountPaise, `rwmc_${Date.now()}`, { kind: row.kind });
  await db.payment.create({ data: { ...row, gateway: "RAZORPAY", gatewayOrderId: order.id } });
  return { gateway: "RAZORPAY", keyId: env.razorpayKeyId, orderId: order.id, amount: row.amountPaise, description: row.description };
}

/** True if this member already has a successful, unrefunded payment for the event (so they can re-register for free). */
export async function hasPaidForEvent(userId: string, eventId: string): Promise<boolean> {
  return Boolean(await db.payment.findFirst({ where: { userId, eventId, kind: "EVENT", status: "PAID", note: null } }));
}

/** Works out the price on the server (never trusting the browser), creates a Razorpay order and records it. */
export async function startPayment(userId: string, p: Purchase): Promise<Checkout | { error: string }> {
  if (!env.paymentsEnabled) return { error: "Online payment isn't available right now." };
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) return { error: "Please log in again." };

  let amountPaise: number;
  let description: string;
  if (p.kind === "EVENT") {
    const e = await db.event.findUnique({ where: { id: p.eventId } });
    if (!e || e.status !== "PUBLISHED" || e.startsAt < new Date() || e.registrationUrl) return { error: "Registration for this event is closed." };
    if (e.priceInr <= 0) return { error: "This event is free. Just register." };
    const reg = await db.registration.findUnique({ where: { eventId_userId: { eventId: e.id, userId } } });
    if (reg && reg.status !== "CANCELLED") return { error: "You're already registered for this event." };
    if (await hasPaidForEvent(userId, e.id)) return { error: "You've already paid for this event. Just register again." };
    // Never take money for a place that doesn't exist: paid events have no paid waitlist.
    if (e.capacity !== null && (await db.registration.count({ where: { eventId: e.id, status: "GOING" } })) >= e.capacity) return { error: "Sorry, this event is full." };
    amountPaise = e.priceInr * 100;
    description = e.title;
  } else {
    const plan = PLANS[p.plan as PlanKey];
    if (!plan || plan.price <= 0) return { error: "That plan can't be bought online." };
    if (user.plan === "ELITE" && p.plan === "MEMBER" && user.membershipUntil && user.membershipUntil > new Date()) {
      return { error: "Your Performance membership is still active." };
    }
    amountPaise = plan.price * 100;
    description = `${plan.name} membership, 1 month`;
  }

  try {
    return await openOrder({ userId, kind: p.kind, eventId: p.kind === "EVENT" ? p.eventId : null, plan: p.kind === "MEMBERSHIP" ? p.plan : null, description, amountPaise });
  } catch (e) {
    console.error("[payments] could not create order", e);
    return { error: "We couldn't start the payment. Please try again in a minute." };
  }
}

/** Order for the paid add-on of an open registration. The private token identifies who is paying; no account needed. */
export async function startAddonPayment(token: string): Promise<(Checkout & { prefill: { name: string; email: string; contact: string } }) | { error: string }> {
  if (!env.paymentsEnabled) return { error: "Online payment isn't available right now." };
  const x = await db.eventEntry.findUnique({ where: { token }, include: { event: true } });
  if (!x || x.status !== "CONFIRMED" || !x.event.addonLabel || x.event.addonPriceInr <= 0) return { error: "We couldn't find that registration." };
  if (x.addonPaid) return { error: "You've already paid for this." };
  const closes = x.event.registrationClosesAt ?? x.event.startsAt;
  if (x.event.status !== "PUBLISHED" || closes < new Date()) return { error: "Payments for this event are closed." };
  if (x.event.addonRequired && x.event.capacity !== null && (await db.eventEntry.count({ where: { eventId: x.eventId, status: "CONFIRMED", addonPaid: true } })) >= x.event.capacity) return { error: "Sorry, all slots are filled." };
  const amountPaise = x.event.addonPriceInr * 100;
  const description = `${x.event.addonLabel} - ${x.event.title}`;
  try {
    const checkout = await openOrder({ kind: "ADDON", eventId: x.eventId, entryId: x.id, description, amountPaise });
    return { ...checkout, prefill: { name: x.name, email: x.email, contact: x.phone } };
  } catch (e) {
    console.error("[payments] could not create add-on order", e);
    return { error: "We couldn't start the payment. Please try again in a minute." };
  }
}

/** One calendar month later, clamped to the month's end (31 Jan -> 28 Feb, not 3 March). */
export function addMonth(d: Date): Date {
  const r = new Date(d);
  r.setUTCMonth(r.getUTCMonth() + 1);
  if (r.getUTCDate() !== d.getUTCDate()) r.setUTCDate(0);
  return r;
}

export type Fulfilment = "paid" | "already" | "unknown_order" | "wrong_amount" | "needs_refund";

/**
 * Delivers what was bought. Safe to call any number of times for the same order (the checkout window and the webhook
 * both call it): only the first call changes anything, and payment and delivery are committed together.
 */
export async function fulfilPayment(orderId: string, paymentId: string, amountPaise: number): Promise<{ result: Fulfilment; paymentRowId?: string }> {
  const row = await db.payment.findUnique({ where: { gatewayOrderId: orderId } });
  if (!row) return { result: "unknown_order" };
  if (row.amountPaise !== amountPaise) {
    console.error(`[payments] amount mismatch for ${orderId}: expected ${row.amountPaise}, got ${amountPaise}`);
    return { result: "wrong_amount" };
  }
  return db.$transaction(async (tx) => {
    // The conditional update is the lock: whoever flips the status first delivers.
    const claimed = await tx.payment.updateMany({
      where: { id: row.id, status: { in: ["CREATED", "FAILED"] } },
      data: { status: "PAID", gatewayPaymentId: paymentId, paidAt: new Date() },
    });
    if (claimed.count !== 1) return { result: "already" as const, paymentRowId: row.id };

    let problem: string | null = null;
    if (row.kind === "ADDON") {
      const x = row.entryId ? await tx.eventEntry.findUnique({ where: { id: row.entryId } }) : null;
      if (!x || x.status !== "CONFIRMED") problem = "Registration was cancelled before the payment completed.";
      else if (x.addonPaid) problem = "Paid twice for the same add-on.";
      else await tx.eventEntry.update({ where: { id: x.id }, data: { addon: true, addonPaid: true } });
    } else if (!row.userId) problem = "Account was deleted before the payment completed.";
    else if (row.kind === "EVENT" && row.eventId) {
      const r = await registerWith(tx, row.eventId, row.userId);
      if (r !== "going") problem = r === "waitlist" ? "Event filled up before payment completed; member is on the waitlist." : "Event was no longer open when payment completed.";
    } else if (row.kind === "MEMBERSHIP" && row.plan) {
      const u = await tx.user.findUniqueOrThrow({ where: { id: row.userId } });
      // Renewing the same plan adds a month to the time left; changing plan starts a new month today.
      const from = u.plan === row.plan && u.membershipUntil && u.membershipUntil > new Date() ? u.membershipUntil : new Date();
      await tx.user.update({ where: { id: u.id }, data: { plan: row.plan, membershipUntil: addMonth(from) } });
    }
    if (problem) await tx.payment.update({ where: { id: row.id }, data: { note: problem } });
    return { result: problem ? ("needs_refund" as const) : ("paid" as const), paymentRowId: row.id };
  });
}

/** Called after the checkout window reports success. Checks the signature, then asks Razorpay itself what happened. */
export async function confirmCheckout(userId: string, orderId: string, paymentId: string, signature: string) {
  if (!verifyCheckoutSignature(orderId, paymentId, signature)) return { result: "bad_signature" as const };
  const row = await db.payment.findFirst({ where: { gatewayOrderId: orderId, userId } });
  if (!row) return { result: "unknown_order" as const };
  return settle(orderId, paymentId, row.amountPaise);
}

/** The same check for an open registration, matched to the person by their private token instead of a login. */
export async function confirmAddonCheckout(token: string, orderId: string, paymentId: string, signature: string) {
  if (!verifyCheckoutSignature(orderId, paymentId, signature)) return { result: "bad_signature" as const };
  const x = await db.eventEntry.findUnique({ where: { token } });
  const row = x ? await db.payment.findFirst({ where: { gatewayOrderId: orderId, entryId: x.id } }) : null;
  if (!row) return { result: "unknown_order" as const };
  return settle(orderId, paymentId, row.amountPaise);
}

async function settle(orderId: string, paymentId: string, amountPaise: number) {
  let p = await fetchPayment(paymentId);
  if (p.order_id !== orderId) return { result: "unknown_order" as const };
  if (p.status === "authorized") p = await capturePayment(paymentId, amountPaise);
  if (p.status !== "captured") return { result: "pending" as const };
  return fulfilPayment(orderId, paymentId, p.amount);
}

/**
 * Asks PhonePe what happened to an order and delivers if it was paid. Used when the payer returns, by the webhook, and by
 * staff re-checking a stuck payment. Safe to repeat.
 */
export async function settlePhonepe(orderId: string): Promise<{ result: Fulfilment | "pending" | "failed"; paymentRowId?: string }> {
  const row = await db.payment.findUnique({ where: { gatewayOrderId: orderId } });
  if (!row || row.gateway !== "PHONEPE") return { result: "unknown_order" };
  if (row.status === "PAID" || row.status === "REFUNDED") return { result: "already", paymentRowId: row.id };
  const s = await phonepeStatus(orderId);
  if (s.state === "COMPLETED") {
    const txn = s.paymentDetails?.find((d) => d.state === "COMPLETED")?.transactionId ?? s.orderId;
    return fulfilPayment(orderId, txn, Number(s.amount));
  }
  if (s.state === "FAILED") {
    await db.payment.updateMany({ where: { id: row.id, status: "CREATED" }, data: { status: "FAILED" } });
    return { result: "failed", paymentRowId: row.id };
  }
  return { result: "pending", paymentRowId: row.id };
}

export type HostedPayment = { id: string; orderId?: string; amount: number; email?: string; contact?: string };

const last10 = (s: string) => s.replace(/\D/g, "").slice(-10);

/**
 * A payment made on a Razorpay Payment Button or Link, which the site did not start. It is matched to a registration by
 * exact amount plus the payer's email or mobile number. Anything unclear is recorded for staff instead of guessed.
 * Safe to repeat: one row per Razorpay payment id.
 */
export async function recordHostedPayment(p: HostedPayment): Promise<{ result: "paid" | "unmatched" | "duplicate" | "already" | "ignored"; paymentRowId?: string }> {
  if (await db.payment.findUnique({ where: { gatewayPaymentId: p.id } })) return { result: "already" };
  // Only upcoming events that use a button or link, and only the exact add-on price; other club payments are left alone.
  const events = (await db.event.findMany({ where: { status: { in: RUNNING_STATUSES }, startsAt: { gt: new Date() }, OR: [{ addonButtonId: { not: null } }, { addonPaymentLink: { not: null } }] } }))
    .filter((e) => e.addonLabel && e.addonPriceInr * 100 === p.amount);
  if (events.length === 0) return { result: "ignored" };

  const email = p.email?.trim().toLowerCase() ?? "";
  const phone = last10(p.contact ?? "");
  const entries = await db.eventEntry.findMany({ where: { eventId: { in: events.map((e) => e.id) }, status: "CONFIRMED" } });
  const byEmail = entries.filter((x) => email && x.email === email);
  // The email identifies one person; a mobile number is used only if the email matches nobody.
  const matches = byEmail.length ? byEmail : entries.filter((x) => phone.length === 10 && last10(x.phone) === phone);
  const unpaid = matches.filter((x) => !x.addonPaid);

  const entry = unpaid.length === 1 ? unpaid[0] : null;
  const duplicate = !entry && matches.length > 0 && unpaid.length === 0;
  const note = entry ? null
    : duplicate ? `Already paid: this looks like a second payment (${email || p.contact}). Check and refund.`
    : `Couldn't match to one registration. Payer: ${email || "no email"}, ${p.contact || "no mobile"}. Find them and mark paid.`;
  const event = events.find((e) => e.id === (entry ?? matches[0])?.eventId) ?? events[0];

  try {
    const row = await db.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: { kind: "ADDON", gateway: "RAZORPAY", eventId: event.id, entryId: entry?.id ?? null, description: `${event.addonLabel} - ${event.title}`, amountPaise: p.amount,
          status: "PAID", paidAt: new Date(), gatewayOrderId: p.orderId ?? `pay:${p.id}`, gatewayPaymentId: p.id, note },
      });
      if (entry) await tx.eventEntry.update({ where: { id: entry.id }, data: { addon: true, addonPaid: true } });
      return created;
    });
    return { result: entry ? "paid" : duplicate ? "duplicate" : "unmatched", paymentRowId: row.id };
  } catch (e) {
    // Razorpay sends two events for one payment; if the other one got there first there is nothing to do.
    if ((e as { code?: string }).code === "P2002") return { result: "already" };
    throw e;
  }
}
