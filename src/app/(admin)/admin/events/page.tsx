import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, EmptyState, Flash, PageHeader } from "@/components/ui";
import { Pager } from "@/components/Pager";
import { db } from "@/lib/db";
import { EVENT_TYPES, fmtDate, fmtTime, inr } from "@/lib/format";
import { paging } from "@/lib/paging";
import { requireStaff } from "@/lib/session";
import { SubmitButton } from "@/components/client";
import { sendReportNow } from "../actions";

export const metadata: Metadata = { title: "Manage events" };
export const dynamic = "force-dynamic";

export default async function AdminEvents({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; past?: string; page?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  const past = sp.past === "1";
  const where = { startsAt: past ? { lt: new Date() } : { gte: new Date() } };
  const page = paging(sp.page, await db.event.count({ where }), 25);
  const events = await db.event.findMany({ where, orderBy: { startsAt: past ? "desc" : "asc" }, skip: page.skip, take: page.take });
  const ids = events.map((e) => e.id);
  const [regs, entries] = await Promise.all([
    db.registration.groupBy({ by: ["eventId", "status"], where: { eventId: { in: ids } }, _count: { _all: true, checkedInAt: true } }),
    db.eventEntry.groupBy({ by: ["eventId", "addonPaid"], where: { eventId: { in: ids }, status: "CONFIRMED" }, _count: { _all: true } }),
  ]);
  const of = (eventId: string, status: string) => regs.find((r) => r.eventId === eventId && r.status === status)?._count;
  const signedUp = (eventId: string, paidOnly: boolean) => entries.filter((x) => x.eventId === eventId && (!paidOnly || x.addonPaid)).reduce((sum, x) => sum + x._count._all, 0);
  return (
    <>
      <PageHeader title="Events" description="Create runs, races and workshops, and manage registrations." actions={<><form action={sendReportNow}><SubmitButton className="btn btn-sm" pendingText="Sending…">Email report now</SubmitButton></form><Link href={past ? "/admin/events" : "/admin/events?past=1"} className="btn btn-sm">{past ? "Show upcoming" : "Show past"}</Link><Link href="/admin/events/new" className="btn btn-primary btn-sm"><Plus size={16} /> New event</Link></>} />
      <Flash ok={sp.ok} error={sp.error} />
      {events.length === 0 ? <EmptyState title={past ? "No past events" : "No upcoming events"} action={<Link href="/admin/events/new" className="btn btn-primary btn-sm">Create an event</Link>} /> : (
        <div className="card overflow-x-auto !p-2 sm:!p-3">
          <table className="table">
            <thead><tr><th>Event</th><th>When</th><th>Status</th><th className="text-right">Going</th><th className="text-right">Waitlist</th><th className="text-right">Checked in</th><th className="text-right">Fee</th></tr></thead>
            <tbody>{events.map((e) => {
              const going = of(e.id, "GOING");
              return (
                <tr key={e.id}>
                  <td><Link href={`/admin/events/${e.id}`} className="font-semibold hover:text-brand">{e.title}</Link><div className="text-xs text-muted">{EVENT_TYPES[e.type]?.label} &middot; {e.location}{e.registrationUrl && <> &middot; registers on external link</>}</div></td>
                  <td className="whitespace-nowrap text-muted">{fmtDate(e.startsAt)}<br />{fmtTime(e.startsAt)}</td>
                  <td><Badge tone={e.status === "PUBLISHED" ? "badge-good" : e.status === "DRAFT" ? "badge-warn" : "badge-bad"}>{e.status === "PUBLISHED" ? "Published" : e.status === "DRAFT" ? "Draft" : "Cancelled"}</Badge></td>
                  <td className="text-right tabular-nums">{e.openForm ? signedUp(e.id, e.addonRequired) : e.registrationUrl ? "\u2013" : <>{going?._all ?? 0}{e.capacity ? ` / ${e.capacity}` : ""}</>}</td>
                  <td className="text-right tabular-nums">{e.registrationUrl ? "\u2013" : (of(e.id, "WAITLIST")?._all ?? 0)}</td>
                  <td className="text-right tabular-nums">{e.registrationUrl ? "\u2013" : (going?.checkedInAt ?? 0)}</td>
                  <td className="text-right">{inr(e.priceInr)}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      <Pager {...page} href={(n) => `/admin/events?${new URLSearchParams({ ...(past ? { past: "1" } : {}), page: String(n) })}`} label="Event pages" />
    </>
  );
}
