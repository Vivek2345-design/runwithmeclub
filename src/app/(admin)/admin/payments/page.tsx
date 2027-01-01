import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SubmitButton } from "@/components/client";
import { EmptyState, Flash, PageHeader, StatCard } from "@/components/ui";
import { recheckPayment } from "../actions";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { fmtDateTime, inr } from "@/lib/format";
import { currentMonthRange } from "@/lib/queries";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

const TONE: Record<string, string> = { PAID: "badge-good", CREATED: "", FAILED: "badge-bad", REFUNDED: "badge-warn" };
const LABEL: Record<string, string> = { PAID: "Paid", CREATED: "Not completed", FAILED: "Failed", REFUNDED: "Refunded" };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePermission("payments.view");
  const sp = await searchParams;
  const { start, end } = currentMonthRange();
  const [rows, month, all, attention] = await Promise.all([
    db.payment.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { user: { select: { id: true, name: true, email: true } } } }),
    db.payment.aggregate({ where: { status: "PAID", paidAt: { gte: start, lt: end } }, _sum: { amountPaise: true }, _count: true }),
    db.payment.aggregate({ where: { status: "PAID" }, _sum: { amountPaise: true }, _count: true }),
    db.payment.count({ where: { status: "PAID", note: { not: null } } }),
  ]);
  return (
    <>
      <PageHeader title="Payments" description="Event fees, add-ons and memberships paid online. Issue refunds from the payment gateway's dashboard; they show here automatically." actions={<a href="/admin/payments/export" className="btn btn-sm"><Download size={16} /> Export CSV</a>} />
      <Flash ok={sp.ok} error={sp.error} />
      {!env.paymentsEnabled && <p className="mb-5 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">Online payment is switched off. Add the PhonePe (or Razorpay) keys to turn it on.</p>}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="This month" value={inr(Math.round((month._sum.amountPaise ?? 0) / 100))} hint={`${month._count} payments`} tone="good" />
        <StatCard label="All time" value={inr(Math.round((all._sum.amountPaise ?? 0) / 100))} hint={`${all._count} payments`} />
        <StatCard label="Needs attention" value={attention} hint="Refund or match by hand" tone={attention ? "warn" : "teal"} />
      </div>
      {rows.length === 0 ? <EmptyState title="No payments yet" /> : (
        <div className="card overflow-x-auto !p-2 sm:!p-3">
          <table className="table">
            <thead><tr><th>Date</th><th>Member</th><th>For</th><th className="text-right">Amount</th><th>Status</th><th>Gateway reference</th></tr></thead>
            <tbody>{rows.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap text-muted">{fmtDateTime(p.createdAt)}</td>
                <td>{p.user ? <Link href={`/admin/members/${p.user.id}`} className="font-medium hover:text-brand">{p.user.name}</Link> : <span className="text-muted">{p.kind === "ADDON" ? "Event registration" : "Deleted account"}</span>}</td>
                <td>{p.description}{p.note && <div className="text-xs text-warn">{p.note}</div>}</td>
                <td className="text-right tabular-nums">{inr(p.amountPaise / 100)}</td>
                <td><span className={`badge ${TONE[p.status] ?? ""}`}>{LABEL[p.status] ?? p.status}</span>{p.gateway === "PHONEPE" && (p.status === "CREATED" || p.status === "FAILED") && <form action={recheckPayment.bind(null, p.gatewayOrderId)} className="mt-1"><SubmitButton className="btn btn-sm btn-ghost" pendingText="…">Check status</SubmitButton></form>}</td>
                <td className="font-mono text-xs text-muted">{p.gateway === "PHONEPE" ? "PhonePe" : "Razorpay"}<br />{p.gatewayPaymentId ?? p.gatewayOrderId}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
