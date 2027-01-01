"use server";

import { ageProblem } from "@/lib/age";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rateLimited } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { awaitingGuardian } from "@/lib/member-guard";
import { confirmAddonCheckout, confirmCheckout, startAddonPayment, startPayment, type Checkout } from "@/lib/payments";
import { paymentEmail } from "@/lib/receipts";
import { getUser } from "@/lib/session";
import { needsStravaConnection } from "@/lib/strava-gate";

const purchaseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("EVENT"), eventId: z.string().min(1).max(40) }),
  z.object({ kind: z.literal("MEMBERSHIP"), plan: z.enum(["MEMBER", "ELITE"]) }),
  z.object({ kind: z.literal("ADDON"), token: z.string().min(20).max(80) }),
]);

export type StartResult = (Checkout & { prefill: { name: string; email: string; contact: string } }) | { error: string };

export async function startCheckout(input: unknown): Promise<StartResult> {
  const p = purchaseSchema.safeParse(input);
  if (!p.success) return { error: "Something was wrong with that request." };
  // Add-ons bought through an open registration need no account.
  if (p.data.kind === "ADDON") {
    if (rateLimited(`pay:${p.data.token}`, 10, 10 * 60 * 1000)) return { error: "Too many attempts. Please wait a few minutes." };
    return startAddonPayment(p.data.token);
  }
  const user = await getUser();
  if (!user) return { error: "Please log in first." };
  if (await awaitingGuardian(user)) return { error: "Your parent or guardian needs to give consent first." };
  if (p.data.kind === "EVENT" && needsStravaConnection(user, env.requireStrava)) return { error: "Please connect Strava before registering for events." };
  if (rateLimited(`pay:${user.id}`, 10, 10 * 60 * 1000)) return { error: "Too many attempts. Please wait a few minutes." };
  // Checked before any money moves, so nobody pays for an event they are too young to enter.
  if (p.data.kind === "EVENT") {
    const event = await db.event.findUnique({ where: { id: p.data.eventId }, select: { minAge: true, startsAt: true } });
    const age = event && ageProblem(user.dateOfBirth, event);
    if (age) return { error: age === "underage" ? "You are below the minimum age for this event." : "Add your date of birth in your profile first." };
  }
  const r = await startPayment(user.id, p.data);
  if ("error" in r) return r;
  return { ...r, prefill: { name: user.name, email: user.email, contact: user.phone ?? "" } };
}

const confirmSchema = z.object({ orderId: z.string().max(60), paymentId: z.string().max(60), signature: z.string().max(200), token: z.string().max(80).optional() });

export async function confirmPayment(input: unknown): Promise<{ redirectTo: string } | { error: string }> {
  const user = await getUser();
  const p = confirmSchema.safeParse(input);
  if (!p.success || (!user && !p.data.token)) return { error: "We couldn't confirm that payment. If money left your account, please contact us." };
  const later = { error: "Your payment is still being confirmed. We'll email you once it's done. Please don't pay again." };
  let r;
  try {
    const { orderId, paymentId, signature, token } = p.data;
    r = token ? await confirmAddonCheckout(token, orderId, paymentId, signature) : await confirmCheckout(user!.id, orderId, paymentId, signature);
  } catch (e) {
    console.error("[payments] confirm failed; the webhook will finish it", e);
    return later;
  }
  if (r.result === "pending") return later;
  if (r.result === "bad_signature" || r.result === "unknown_order" || r.result === "wrong_amount") {
    return { error: "We couldn't verify that payment. If money left your account, please contact us." };
  }
  if ((r.result === "paid" || r.result === "needs_refund") && r.paymentRowId) void paymentEmail(r.paymentRowId);

  const row = await db.payment.findUnique({ where: { gatewayOrderId: p.data.orderId } });
  revalidatePath("/", "layout");
  const event = row?.eventId ? await db.event.findUnique({ where: { id: row.eventId }, select: { slug: true } }) : null;
  const page = !event ? "/profile" : p.data.token ? `/events/${event.slug}/registered/${p.data.token}` : `/events/${event.slug}`;
  return { redirectTo: `${page}?${row?.note ? "error=payment_refund" : `ok=${p.data.token ? "addon_paid" : event ? "paid" : "membership_paid"}`}` };
}
