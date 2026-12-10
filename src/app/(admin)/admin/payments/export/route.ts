import { toCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import { getUser, isStaff } from "@/lib/session";

export async function GET() {
  const me = await getUser();
  if (!me || !isStaff(me)) return new Response("Forbidden", { status: 403 });
  const rows = await db.payment.findMany({ orderBy: { createdAt: "desc" }, include: { user: true } });
  const csv = toCsv([
    ["Created", "Paid at", "Member", "Email", "Type", "Description", "Amount (INR)", "Status", "Order ID", "Payment ID", "Note"],
    ...rows.map((p) => [p.createdAt.toISOString(), p.paidAt?.toISOString(), p.user?.name, p.user?.email, p.kind, p.description, p.amountPaise / 100, p.status, p.razorpayOrderId, p.razorpayPaymentId, p.note]),
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="payments-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
