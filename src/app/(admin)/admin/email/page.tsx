import type { Metadata } from "next";
import { ConfirmButton, SubmitButton } from "@/components/client";
import { EmailComposer } from "@/components/EmailComposer";
import { Badge, EmptyState, Flash, PageHeader } from "@/components/ui";
import { audienceOptions } from "@/lib/campaign";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { requirePermission } from "@/lib/session";
import { discardEmail, retryEmail } from "../actions";
import { sendEmailAction } from "../email-actions";

export const metadata: Metadata = { title: "Send email" };
export const dynamic = "force-dynamic";

const KIND = { ANNOUNCEMENT: "Announcement", EVENT: "Event", GROUP: "Group", CUSTOM: "Custom" } as const;

export default async function EmailPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePermission("email");
  const sp = await searchParams;
  const [options, recent, stuck] = await Promise.all([
    audienceOptions(),
    db.emailCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { createdBy: { select: { name: true } } } }),
    // Anything that has failed at least once: still being retried, or given up on.
    db.emailOutbox.findMany({ where: { OR: [{ status: "DEAD" }, { status: "PENDING", attempts: { gt: 0 } }] }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, to: true, subject: true, status: true, attempts: true, lastError: true, createdAt: true } }),
  ]);
  return (
    <>
      <PageHeader title="Send email" description="Email all members, or just one pace group. You can also use the Email buttons on announcements, events and groups." />
      <Flash ok={sp.ok} error={sp.error} />
      {stuck.length > 0 && (
        <section className="card mb-6 !border-warn/50 !p-2 sm:!p-4">
          <h2 className="mb-1 px-2 font-bold sm:px-0">Emails that have not gone through ({stuck.length})</h2>
          <p className="mb-2 px-2 text-xs text-muted sm:px-0">Automatic emails are retried for about a day. Those marked &ldquo;Gave up&rdquo; need you: check the address or the email service, then try again.</p>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>When</th><th>To and subject</th><th>State</th><th className="relative"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{stuck.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap text-muted">{fmtDateTime(m.createdAt)}</td>
                  <td><div className="font-medium">{m.subject}</div><div className="break-all text-xs text-muted">{m.to}</div>{m.lastError && <div className="max-w-md break-words text-xs text-bad">{m.lastError}</div>}</td>
                  <td className="whitespace-nowrap">{m.status === "DEAD" ? <Badge tone="badge-bad">Gave up</Badge> : <Badge tone="badge-warn">Retrying ({m.attempts})</Badge>}</td>
                  <td className="text-right">
                    <div className="flex justify-end gap-2">
                      {m.status === "DEAD" && <form action={retryEmail.bind(null, m.id)}><SubmitButton className="btn btn-sm" pendingText="…">Try again</SubmitButton></form>}
                      <form action={discardEmail.bind(null, m.id)}><ConfirmButton message={`Discard the email to ${m.to}? It will not be sent.`} className="btn btn-sm btn-ghost btn-danger">Discard</ConfirmButton></form>
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[28rem_minmax(0,1fr)]">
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
