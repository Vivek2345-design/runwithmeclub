import { db } from "@/lib/db";
import { readCapped } from "@/lib/http";
import { fulfilPayment } from "@/lib/payments";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { paymentEmail } from "@/lib/receipts";

// Razorpay calls this server-to-server, so a payment still counts if the member closes the window early.
// A 500 makes Razorpay retry later, which is safe because fulfilment happens only once.
export async function POST(req: Request) {
  const raw = await readCapped(req);
  if (raw === null) return new Response("Too large", { status: 413 });
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature") ?? "")) return new Response("Invalid signature", { status: 400 });

  let body: {
    event?: string;
    payload?: { payment?: { entity?: { id: string; order_id?: string; amount: number; status: string; email?: string; contact?: string } }; refund?: { entity?: { payment_id: string; amount: number } } };
  };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  try {
    const pay = body.payload?.payment?.entity;
    if ((body.event === "payment.captured" || body.event === "order.paid") && pay && pay.status === "captured") {
      // Only orders this site created are delivered; any other payment in the Razorpay account is left alone.
      const r = pay.order_id ? await fulfilPayment(pay.order_id, pay.id, pay.amount) : null;
      if ((r?.result === "paid" || r?.result === "needs_refund") && r.paymentRowId) void paymentEmail(r.paymentRowId);
    } else if (body.event === "payment.failed" && pay?.order_id) {
      // A later successful attempt on the same order still goes through.
      await db.payment.updateMany({ where: { gatewayOrderId: pay.order_id, status: "CREATED" }, data: { status: "FAILED" } });
    } else if (body.event === "refund.processed" && body.payload?.refund?.entity) {
      const { payment_id, amount } = body.payload.refund.entity;
      // Only a full refund changes the status; partial refunds are visible in the Razorpay dashboard.
      await db.payment.updateMany({ where: { gatewayPaymentId: payment_id, status: "PAID", amountPaise: { lte: amount } }, data: { status: "REFUNDED" } });
    }
  } catch (e) {
    console.error("[payments] webhook failed", e);
    return new Response("Error", { status: 500 });
  }
  return new Response("OK");
}
