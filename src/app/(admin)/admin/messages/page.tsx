import { Mail } from "lucide-react";
import type { Metadata } from "next";
import { ConfirmButton, SubmitButton } from "@/components/client";
import { Pager } from "@/components/Pager";
import { EmptyState, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { paging } from "@/lib/paging";
import { requirePermission } from "@/lib/session";
import { blockMessageSender, deleteAllMessages, deleteMessage, setMessageStatus, unblockSender } from "../actions";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ view?: string; page?: string }> }) {
  await requirePermission("inbox");
  const sp = await searchParams;
  const archived = sp.view === "archived";
  const where = { status: archived ? "ARCHIVED" : { not: "ARCHIVED" } };
  const total = await db.contactMessage.count({ where });
  const page = paging(sp.page, total, 25);
  const [msgs, blocked] = await Promise.all([
    db.contactMessage.findMany({ where, orderBy: { createdAt: "desc" }, skip: page.skip, take: page.take }),
    db.blockedSender.findMany({ orderBy: { createdAt: "desc" } }),
  ]);
  const href = (n: number) => `/admin/messages?${new URLSearchParams({ ...(archived ? { view: "archived" } : {}), page: String(n) })}`;
  return (
    <>
      <PageHeader title="Messages" description="Enquiries sent through the Contact form." actions={<div className="flex flex-wrap gap-2">
        <a href={archived ? "/admin/messages" : "/admin/messages?view=archived"} className="btn btn-sm">{archived ? "Show inbox" : "Show archived"}</a>
        {total > 0 && <form action={deleteAllMessages.bind(null, archived ? "archived" : "inbox")}><ConfirmButton message={`Permanently delete all ${total} ${archived ? "archived" : "inbox"} messages? This cannot be undone.`}>Delete all ({total})</ConfirmButton></form>}
      </div>} />
      {msgs.length === 0 ? <EmptyState icon={<Mail size={22} />} title={archived ? "No archived messages" : "Inbox zero"} text="New enquiries will appear here." /> : (
        <ul className="space-y-3">{msgs.map((m) => (
          <li key={m.id} className={`card ${m.status === "NEW" ? "!border-brand/50" : ""}`}>
            <div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">{m.subject}</h2>{m.status === "NEW" && <span className="badge badge-brand">New</span>}</div>
            <p className="text-xs text-muted">{m.name} &middot; <a className="underline" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject}`)}`}>{m.email}</a> &middot; {fmtDateTime(m.createdAt)}</p>
            <p className="mt-3 whitespace-pre-line text-sm leading-6">{m.body}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a className="btn btn-sm btn-primary" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject}`)}`}>Reply by email</a>
              {m.status === "NEW" && <form action={setMessageStatus.bind(null, m.id, "READ")}><SubmitButton className="btn btn-sm" pendingText="…">Mark as read</SubmitButton></form>}
              {m.status !== "ARCHIVED" ? <form action={setMessageStatus.bind(null, m.id, "ARCHIVED")}><SubmitButton className="btn btn-sm" pendingText="…">Archive</SubmitButton></form> : <form action={setMessageStatus.bind(null, m.id, "READ")}><SubmitButton className="btn btn-sm" pendingText="…">Move to inbox</SubmitButton></form>}
              <form action={blockMessageSender.bind(null, m.id)}><ConfirmButton message={`Block ${m.email} and delete all messages from this address?`} className="btn btn-sm btn-danger">Block sender</ConfirmButton></form>
              <form action={deleteMessage.bind(null, m.id)}><ConfirmButton message="Delete this message permanently?" className="btn btn-sm btn-ghost btn-danger">Delete</ConfirmButton></form>
            </div>
          </li>
        ))}</ul>
      )}
      <Pager {...page} href={href} label="Message pages" />
      {blocked.length > 0 && (
        <section className="card mt-8">
          <h2 className="font-bold">Blocked senders ({blocked.length})</h2>
          <ul className="mt-3 space-y-2 text-sm">{blocked.map((b) => (
            <li key={b.value} className="flex items-center justify-between gap-3"><span className="break-all">{b.value}</span><form action={unblockSender.bind(null, b.value)}><SubmitButton className="btn btn-sm" pendingText="…">Unblock</SubmitButton></form></li>
          ))}</ul>
        </section>
      )}
    </>
  );
}
