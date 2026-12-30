import { db } from "./db";
import { env } from "./env";
import { mail, sendEmail } from "./email";
import { fmtDateLong, fmtTime, inr } from "./format";

/** Emails a receipt, or an apology when money was taken but the purchase couldn't be delivered. */
export async function paymentEmail(paymentRowId: string) {
  // Sent in the background after a payment, so a problem here must never surface as a crash.
  try {
    return await send(paymentRowId);
  } catch (e) {
    console.error("[payments] receipt email failed", e);
    return false;
  }
}

async function send(paymentRowId: string) {
  const p = await db.payment.findUnique({ where: { id: paymentRowId }, include: { user: true } });
  if (!p) return false;
  const entry = p.entryId ? await db.eventEntry.findUnique({ where: { id: p.entryId }, include: { event: true } }) : null;
  const to = p.user ?? entry;
  if (!to) return false;
  const amount = inr(p.amountPaise / 100);
  const registers = !p.note && entry?.event.addonRequired;
  const where = registers ? `\n\nYou're registered for ${entry.event.title}.\n${fmtDateLong(entry.event.startsAt)}, ${fmtTime(entry.event.startsAt)} IST\n${entry.event.location}${entry.event.mapUrl ? `\nMap: ${entry.event.mapUrl}` : ""}` : "";
  const body = p.note
    ? `Hi ${to.name.split(" ")[0]},\n\nWe received your payment of ${amount} for ${p.description}, but we couldn't complete it. The club team will contact you about a refund.\n\nPayment reference: ${p.gatewayPaymentId}`
    : `Hi ${to.name.split(" ")[0]},\n\nThank you. We received your payment of ${amount} for ${p.description}.${where}\n\nPayment reference: ${p.gatewayPaymentId}`;
  return sendEmail(mail(to.email, p.note ? `Payment received, refund needed: ${p.description}` : registers ? `Registered: ${entry.event.title}` : `Payment receipt: ${p.description}`, body, entry ? { label: "View my registration", url: `${env.appUrl}/events/${entry.event.slug}/registered/${entry.token}` } : { label: "View your profile", url: `${env.appUrl}/profile` }));
}
