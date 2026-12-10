import { PLANS, type PlanKey } from "./brand";
import { db } from "./db";
import { env } from "./env";
import { registerWith } from "./events";
import { capturePayment, createOrder, fetchPayment, verifyCheckoutSignature } from "./razorpay";

export type Purchase = { kind: "EVENT"; eventId: string } | { kind: "MEMBERSHIP"; plan: "MEMBER" | "ELITE" };

export type Checkout = { keyId: string; orderId: string; amount: number; description: string };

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
    const order = await createOrder(amountPaise, `rwmc_${Date.now()}`, { kind: p.kind, userId });
    await db.payment.create({
      data: { userId, kind: p.kind, eventId: p.kind === "EVENT" ? p.eventId : null, plan: p.kind === "MEMBERSHIP" ? p.plan : null, description, amountPaise, razorpayOrderId: order.id },
    });
    return { keyId: env.razorpayKeyId, orderId: order.id, amount: amountPaise, description };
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
  const amountPaise = x.event.addonPriceInr * 100;
  const description = `${x.event.addonLabel} - ${x.event.title}`;
  try {
    const order = await createOrder(amountPaise, `rwmc_${Date.now()}`, { kind: "ADDON", entryId: x.id });
    await db.payment.create({ data: { kind: "ADDON", eventId: x.eventId, entryId: x.id, description, amountPaise, razorpayOrderId: order.id } });
    return { keyId: env.razorpayKeyId, orderId: order.id, amount: amountPaise, description, prefill: { name: x.name, email: x.email, contact: x.phone } };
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
  const row = await db.payment.findUnique({ where: { razorpayOrderId: orderId } });
  if (!row) return { result: "unknown_order" };
  if (row.amountPaise !== amountPaise) {
    console.error(`[payments] amount mismatch for ${orderId}: expected ${row.amountPaise}, got ${amountPaise}`);
    return { result: "wrong_amount" };
  }
  return db.$transaction(async (tx) => {
    // The conditional update is the lock: whoever flips the status first delivers.
    const claimed = await tx.payment.updateMany({
      where: { id: row.id, status: { in: ["CREATED", "FAILED"] } },
      data: { status: "PAID", razorpayPaymentId: paymentId, paidAt: new Date() },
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
  const row = await db.payment.findFirst({ where: { razorpayOrderId: orderId, userId } });
  if (!row) return { result: "unknown_order" as const };
  return settle(orderId, paymentId, row.amountPaise);
}

/** The same check for an open registration, matched to the person by their private token instead of a login. */
export async function confirmAddonCheckout(token: string, orderId: string, paymentId: string, signature: string) {
  if (!verifyCheckoutSignature(orderId, paymentId, signature)) return { result: "bad_signature" as const };
  const x = await db.eventEntry.findUnique({ where: { token } });
  const row = x ? await db.payment.findFirst({ where: { razorpayOrderId: orderId, entryId: x.id } }) : null;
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
