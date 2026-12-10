import { db } from "./db";
import { env } from "./env";
import { mail, sendEmail } from "./email";
import { inr } from "./format";

/** Emails a receipt, or an apology when money was taken but the purchase couldn't be delivered. */
export async function paymentEmail(paymentRowId: string) {
  const p = await db.payment.findUnique({ where: { id: paymentRowId }, include: { user: true } });
  if (!p?.user) return false;
  const amount = inr(p.amountPaise / 100);
  const body = p.note
    ? `Hi ${p.user.name.split(" ")[0]},\n\nWe received your payment of ${amount} for ${p.description}, but we couldn't complete it. The club team will contact you about a refund.\n\nPayment reference: ${p.razorpayPaymentId}`
    : `Hi ${p.user.name.split(" ")[0]},\n\nThank you. We received your payment of ${amount} for ${p.description}.\n\nPayment reference: ${p.razorpayPaymentId}`;
  return sendEmail(mail(p.user.email, p.note ? `Payment received, refund needed: ${p.description}` : `Payment receipt: ${p.description}`, body, { label: "View your profile", url: `${env.appUrl}/profile` }));
}
