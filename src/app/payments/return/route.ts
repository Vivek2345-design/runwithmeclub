import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { settlePhonepe } from "@/lib/payments";
import { paymentEmail } from "@/lib/receipts";

// Where PhonePe sends the payer afterwards. Arriving here proves nothing: we ask PhonePe for the real status.
export async function GET(req: Request) {
  const orderId = new URL(req.url).searchParams.get("o") ?? "";
  const go = (path: string) => NextResponse.redirect(`${env.appUrl}${path}`, 303);
  const row = /^rwmc_[A-Za-z0-9_-]{20,40}$/.test(orderId) ? await db.payment.findUnique({ where: { gatewayOrderId: orderId } }) : null;
  if (!row) return go("/events?error=not_found");

  const entry = row.entryId ? await db.eventEntry.findUnique({ where: { id: row.entryId }, include: { event: { select: { slug: true } } } }) : null;
  const event = !entry && row.eventId ? await db.event.findUnique({ where: { id: row.eventId }, select: { slug: true } }) : null;
  const page = entry ? `/events/${entry.event.slug}/registered/${entry.token}` : event ? `/events/${event.slug}` : "/profile";

  let result;
  try {
    const r = await settlePhonepe(orderId);
    result = r.result;
    if ((result === "paid" || result === "needs_refund") && r.paymentRowId) void paymentEmail(r.paymentRowId);
  } catch (e) {
    console.error("[payments] return check failed; the webhook or staff can finish it", e);
    result = "pending";
  }
  const done = await db.payment.findUnique({ where: { id: row.id } });
  if (done?.note) return go(`${page}?error=payment_refund`);
  if (done?.status === "PAID") return go(`${page}?ok=${entry ? "addon_paid" : event ? "paid" : "membership_paid"}`);
  return go(`${page}?error=${result === "failed" ? "payment_failed" : "payment_pending"}`);
}
