import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { roleLabel } from "@/lib/permissions";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "Activity log" };
export const dynamic = "force-dynamic";
const PAGE = 50;

const sentence = (action: string) => action.replace(/[._]/g, " ").replace(/^./, (c) => c.toUpperCase());
const LINKS: Record<string, string> = { user: "/admin/members/", event: "/admin/events/" };

export default async function ActivityLogPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requirePermission("audit");
  const sp = await searchParams;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const [rows, total] = await Promise.all([db.auditLog.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }), db.auditLog.count()]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <>
      <PageHeader title="Activity log" description="What staff did, newest first. Entries cannot be edited here and are kept for two years." />
      {rows.length === 0 ? <EmptyState title="Nothing recorded yet" text="Changes made in the admin area appear here." /> : (
        <div className="card overflow-x-auto !p-2 sm:!p-3">
          <table className="table table-stack">
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap text-muted">{fmtDateTime(r.createdAt)}</td>
                <td data-label="By"><div className="inline font-medium sm:block">{r.actorName}</div><div className="ml-1 inline text-xs text-muted sm:ml-0 sm:block">{roleLabel(r.actorRole)}</div></td>
                <td>{sentence(r.action)}{r.targetId && r.targetType && LINKS[r.targetType] && !r.action.endsWith("deleted") && <div><Link href={`${LINKS[r.targetType]}${r.targetId}`} className="inline-flex min-h-6 items-center text-xs text-brand underline">View {r.targetType === "user" ? "member" : r.targetType}</Link></div>}</td>
                <td className="max-w-md break-words text-muted">{r.summary ?? "–"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {pages > 1 && <div className="mt-4 flex items-center justify-between text-sm text-muted"><span>Page {page} of {pages}</span><div className="flex gap-2">{page > 1 && <Link className="btn btn-sm" href={`/admin/activity?page=${page - 1}`}>Newer</Link>}{page < pages && <Link className="btn btn-sm" href={`/admin/activity?page=${page + 1}`}>Older</Link>}</div></div>}
    </>
  );
}
