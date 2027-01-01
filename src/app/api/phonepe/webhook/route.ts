import { db } from "@/lib/db";
import { readCapped } from "@/lib/http";
import { settlePhonepe } from "@/lib/payments";
import { verifyPhonepeAuth } from "@/lib/phonepe";
import { paymentEmail } from "@/lib/receipts";

// A 500 makes PhonePe retry later, which is safe because delivery happens only once.
export async function POST(req: Request) {
  let body: { event?: string; payload?: { merchantOrderId?: string; originalMerchantOrderId?: string; amount?: number; state?: string } };
  const text = await readCapped(req);
  if (text === null) return new Response("Too large", { status: 413 });
  try {
    body = JSON.parse(text);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const authentic = verifyPhonepeAuth(req.headers.get("authorization") ?? "");
  const { event, payload } = body;
  try {
    if (event?.startsWith("checkout.order.") && payload?.merchantOrderId) {
      // Only a nudge: the status is read from PhonePe itself, so this is safe even if the header doesn't match.
      if (!authentic) console.warn("[payments] PhonePe webhook auth did not match; checking the order status anyway");
      const r = await settlePhonepe(payload.merchantOrderId);
      if ((r.result === "paid" || r.result === "needs_refund") && r.paymentRowId) void paymentEmail(r.paymentRowId);
    } else if (event === "pg.refund.completed") {
      // A refund can't be re-checked this way, so this one is believed only if it proves who sent it.
      if (!authentic) return new Response("Unauthorised", { status: 401 });
      if (payload?.originalMerchantOrderId && payload.state === "COMPLETED") {
        await db.payment.updateMany({ where: { gatewayOrderId: payload.originalMerchantOrderId, gateway: "PHONEPE", status: "PAID", amountPaise: { lte: Number(payload.amount) } }, data: { status: "REFUNDED" } });
      }
    }
  } catch (e) {
    console.error("[payments] PhonePe webhook failed", e);
    return new Response("Error", { status: 500 });
  }
  return new Response("OK");
}
