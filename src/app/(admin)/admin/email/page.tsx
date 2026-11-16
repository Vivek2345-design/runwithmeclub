import type { Metadata } from "next";
import { EmailComposer } from "@/components/EmailComposer";
import { EmptyState, Flash, PageHeader } from "@/components/ui";
import { audienceOptions } from "@/lib/campaign";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { sendEmailAction } from "../email-actions";

export const metadata: Metadata = { title: "Send email" };
export const dynamic = "force-dynamic";

const KIND = { ANNOUNCEMENT: "Announcement", EVENT: "Event", GROUP: "Group", CUSTOM: "Custom" } as const;

export default async function EmailPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  const [options, recent] = await Promise.all([
    audienceOptions(),
    db.emailCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { createdBy: { select: { name: true } } } }),
  ]);
  return (
    <>
      <PageHeader title="Send email" description="Email all members, or just one pace group. You can also use the Email buttons on announcements, events and groups." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid gap-6 xl:grid-cols-[28rem_minmax(0,1fr)]">
        <section className="card h-fit">
          <h2 className="mb-4 font-bold">New message</h2>
          <EmailComposer action={sendEmailAction} options={options} kind="CUSTOM" returnTo="/admin/email" defaults={{ audience: "all" }} />
        </section>
        <section className="card !p-2 sm:!p-4">
          <h2 className="mb-2 px-2 font-bold sm:px-0">Recently sent</h2>
          {recent.length === 0 ? <EmptyState title="Nothing sent yet" text="Emails you send appear here with how many went out." /> : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>When</th><th>Subject</th><th>Sent to</th><th className="text-right">Delivered</th><th>By</th></tr></thead>
                <tbody>{recent.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(c.createdAt)}</td>
                    <td><div className="font-medium">{c.subject}</div><div className="text-xs text-muted">{KIND[c.kind as keyof typeof KIND] ?? c.kind}</div></td>
                    <td className="text-muted">{c.audience}</td>
                    <td className="text-right tabular-nums">{c.sent} / {c.recipients}{c.failed > 0 && <div className="text-xs text-bad">{c.failed} failed</div>}</td>
                    <td className="text-muted">{c.createdBy?.name ?? "–"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <p className="mt-3 px-2 text-xs text-muted sm:px-0">&ldquo;Delivered&rdquo; counts emails accepted by the email provider. In local development nothing is actually sent.</p>
        </section>
      </div>
    </>
  );
}
