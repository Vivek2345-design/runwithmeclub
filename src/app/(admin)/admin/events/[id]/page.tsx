import { Download, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmailComposer } from "@/components/EmailComposer";
import { EntryList } from "@/components/EntryList";
import { EventForm } from "@/components/EventForm";
import { Pager } from "@/components/Pager";
import { ConfirmButton, SubmitButton } from "@/components/client";
import { Avatar, Badge, Flash, PageHeader, StatCard } from "@/components/ui";
import { db } from "@/lib/db";
import { RUNNING_STATUSES, statusBadge } from "@/lib/event-status";
import { audienceOptions } from "@/lib/campaign";
import { fmtDateLong, fmtDateTime, fmtDateShort, fmtTime } from "@/lib/format";
import { paging } from "@/lib/paging";
import { requirePermission } from "@/lib/session";
import { deleteEvent, removeRegistration, setRegistration, toggleCheckIn, updateEvent } from "../../actions";
import { sendEmailAction } from "../../email-actions";

export const metadata: Metadata = { title: "Event" };
export const dynamic = "force-dynamic";

const PAGE = 50;
const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });

export default async function AdminEvent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; q?: string; page?: string }> }) {
  await requirePermission("events");
  const { id } = await params;
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const e = await db.event.findUnique({ where: { id } });
  if (!e) notFound();
  // Members register with their club account unless the event uses the open form or an outside page.
  const club = !e.openForm && !e.registrationUrl;
  const href = (page: number) => `/admin/events/${id}?${new URLSearchParams({ ...(q ? { q } : {}), page: String(page) })}`;

  // Club registrations. Only one page is loaded; the totals are counted by the database.
  const person = q ? { user: { OR: [{ name: contains(q) }, { email: contains(q) }, { phone: contains(q) }] } } : {};
  const goingWhere = { eventId: id, status: "GOING", ...person };
  const waitWhere = { eventId: id, status: "WAITLIST", ...person };
  const [goingTotal, waitTotal, checked, goingFound] = club
    ? await Promise.all([
        db.registration.count({ where: { eventId: id, status: "GOING" } }),
        db.registration.count({ where: { eventId: id, status: "WAITLIST" } }),
        db.registration.count({ where: { eventId: id, status: "GOING", checkedInAt: { not: null } } }),
        db.registration.count({ where: goingWhere }),
      ])
    : [0, 0, 0, 0];
  const goingPage = paging(sp.page, goingFound, PAGE);
  const withUser = { user: { select: { name: true, email: true, phone: true } } };
  const [going, wait] = club
    ? await Promise.all([
        db.registration.findMany({ where: goingWhere, orderBy: { createdAt: "asc" }, skip: goingPage.skip, take: PAGE, include: withUser }),
        db.registration.findMany({ where: waitWhere, orderBy: { createdAt: "asc" }, take: PAGE, include: withUser }),
      ])
    : [[], []];

  // Open-form sign-ups, the same way.
  const who = q ? { OR: [{ name: contains(q) }, { email: contains(q) }, { phone: contains(q) }] } : {};
  const registered = { eventId: id, status: "CONFIRMED", ...(e.addonRequired ? { addonPaid: true } : {}) };
  const notPaid = { eventId: id, status: "CONFIRMED", addonPaid: false };
  const counts = e.openForm
    ? await Promise.all([
        db.eventEntry.count({ where: registered }),
        db.eventEntry.count({ where: { ...registered, addon: true } }),
        db.eventEntry.count({ where: { ...registered, addonPaid: true } }),
        e.addonRequired ? db.eventEntry.count({ where: notPaid }) : 0,
        db.eventEntry.count({ where: { ...registered, ...who } }),
      ]).then(([total, opted, paid, unfinished, found]) => ({ total, opted, paid, unfinished, found }))
    : null;
  const entryPage = paging(sp.page, counts?.found ?? 0, PAGE);
  const [entries, unfinished] = e.openForm
    ? await Promise.all([
        db.eventEntry.findMany({ where: { ...registered, ...who }, orderBy: { createdAt: "asc" }, skip: entryPage.skip, take: PAGE }),
        e.addonRequired ? db.eventEntry.findMany({ where: { ...notPaid, ...who }, orderBy: { createdAt: "desc" }, take: PAGE }) : [],
      ])
    : [[], []];

  // Events registered on an external page have no club registrations, so "only people registered" isn't offered for them.
  const [options, lastEmail] = await Promise.all([
    audienceOptions({ eventId: e.registrationUrl ? undefined : e.id }),
    db.emailCampaign.findFirst({ where: { kind: "EVENT", refId: e.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);

  const row = (r: (typeof going)[number], n: number) => (
    <tr key={r.id}>
      <td className="w-8 text-muted">{n}</td>
      <td><Link href={`/admin/members/${r.userId}`} className="flex items-center gap-2.5 hover:opacity-80"><Avatar name={r.user.name} size={30} /><div className="min-w-0"><div className="truncate font-medium">{r.user.name}</div><div className="truncate text-xs text-muted">{r.user.phone ?? r.user.email}</div></div></Link></td>
      <td className="whitespace-nowrap text-xs text-muted">{fmtDateTime(r.createdAt)}</td>
      <td className="text-right">
        <div className="flex justify-end gap-2">
          {r.status === "GOING" && <form action={toggleCheckIn.bind(null, r.id, e.id)}><SubmitButton className={`btn btn-sm ${r.checkedInAt ? "btn-primary" : ""}`} pendingText="…">{r.checkedInAt ? "✓ Checked in" : "Check in"}</SubmitButton></form>}
          <form action={removeRegistration.bind(null, r.id, e.id)}><ConfirmButton message={`Remove ${r.user.name} from this event?`} className="btn btn-sm btn-ghost btn-danger">Remove</ConfirmButton></form>
        </div>
      </td>
    </tr>
  );
  const search = (
    <form method="get" role="search" className="mb-4 flex flex-wrap gap-2">
      <input name="q" defaultValue={q} className="input max-w-sm flex-1" placeholder="Find by name, email or phone" aria-label="Find a participant" />
      <button className="btn btn-dark" type="submit">Search</button>
      {q && <Link href={`/admin/events/${id}`} className="btn btn-ghost">Clear</Link>}
    </form>
  );

  // One click between taking sign-ups and being on the website with registration shut.
  const ahead = e.startsAt > new Date();
  const toggle = e.status === "DRAFT" ? { open: false, label: "Show on website, registration closed" }
    : e.status === "PUBLISHED" && ahead ? { open: false, label: "Close registration" }
    : e.status === "CLOSED" && ahead ? { open: true, label: "Reopen registration" }
    : null;

  return (
    <>
      <PageHeader back={{ href: "/admin/events", label: "Events" }} title={e.title} description={fmtDateTime(e.startsAt)}
        actions={<><Badge tone={statusBadge(e.status).tone}>{statusBadge(e.status).label}</Badge>{toggle && <form action={setRegistration.bind(null, e.id, toggle.open)}><SubmitButton className={`btn btn-sm ${toggle.open || e.status === "DRAFT" ? "btn-primary" : "btn-dark"}`} pendingText="Saving…">{toggle.label}</SubmitButton></form>}{e.status !== "DRAFT" && <Link href={`/events/${e.slug}`} className="btn btn-sm" target="_blank"><ExternalLink size={15} /> Public page</Link>}<a href={`/admin/events/${e.id}/export`} className="btn btn-sm"><Download size={15} /> Attendees CSV</a></>} />
      <Flash ok={sp.ok} error={sp.error} />
      {e.openForm && counts ? (
        <div className="mb-6">{search}<EntryList entries={entries} unfinished={unfinished} counts={counts} addonLabel={e.addonLabel} searching={Boolean(q)} pager={<Pager {...entryPage} href={href} label="Registration pages" />} /></div>
      ) : e.registrationUrl ? (
        <div className="mb-6 grid gap-3 md:grid-cols-2">
          <StatCard label="Fee" value={e.priceInr ? `₹${e.priceInr}` : "Free"} tone="teal" />
          <div className="card"><div className="text-xs font-semibold uppercase tracking-wide text-muted">Registration</div><a href={e.registrationUrl} target="_blank" rel="noopener noreferrer" className="mt-2 block break-all text-sm font-semibold text-brand hover:underline">{e.registrationUrl}</a><p className="mt-1 text-xs text-muted">Sign-ups happen on this external page, so the club doesn&rsquo;t count who&rsquo;s going.</p></div>
        </div>
      ) : (
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Going" value={goingTotal} hint={e.capacity ? `of ${e.capacity} places` : "unlimited"} />
        <StatCard label="Waitlist" value={waitTotal} tone="warn" />
        <StatCard label="Checked in" value={checked} tone="good" hint={goingTotal ? `${Math.round((checked / goingTotal) * 100)}% of going` : undefined} />
        <StatCard label="Fee" value={e.priceInr ? `₹${e.priceInr}` : "Free"} tone="teal" />
      </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div className="min-w-0 space-y-6">
          {club && (<>
          {search}
          <section className="card !p-2 sm:!p-4">
            <h2 className="mb-2 px-2 font-bold sm:px-0">Going ({goingTotal})</h2>
            {going.length === 0 ? <p className="px-2 pb-2 text-sm text-muted">{q ? "No one going matches your search." : "No registrations yet."}</p> : <div className="overflow-x-auto"><table className="table"><tbody>{going.map((r, i) => row(r, goingPage.skip + i + 1))}</tbody></table></div>}
            <div className="px-2 pb-1 sm:px-0"><Pager {...goingPage} href={href} label="Registration pages" /></div>
          </section>
          {waitTotal > 0 && <section className="card !p-2 sm:!p-4"><h2 className="mb-2 px-2 font-bold sm:px-0">Waitlist ({waitTotal})</h2>{!q && wait.length < waitTotal && <p className="mb-2 px-2 text-xs text-muted sm:px-0">Showing the first {wait.length}. Search to find someone further down.</p>}{wait.length === 0 ? <p className="px-2 pb-2 text-sm text-muted">No one waiting matches your search.</p> : <div className="overflow-x-auto"><table className="table"><tbody>{wait.map((r, i) => row(r, i + 1))}</tbody></table></div>}</section>}
          </>)}
        </div>
        <aside className="min-w-0 space-y-6">
          {RUNNING_STATUSES.includes(e.status) && (
            <details className="card !p-0" open={sp.error === "no_recipients" || sp.error === "duplicate_email"}>
              <summary className="cursor-pointer select-none px-5 py-4 font-bold">Email members about this event{lastEmail && <span className="ml-2 badge badge-good">Last emailed {fmtDateShort(lastEmail.createdAt)}</span>}</summary>
              <div className="border-t border-line p-5">
                <EmailComposer
                  action={sendEmailAction}
                  options={options}
                  kind="EVENT"
                  refId={e.id}
                  returnTo={`/admin/events/${e.id}`}
                  defaults={{ audience: "all", subject: `Reminder: ${e.title}`, message: `A reminder about ${e.title}.\n\nWhen: ${fmtDateLong(e.startsAt)}, ${fmtTime(e.startsAt)} IST\nWhere: ${e.location}\n\nSee you there!` }}
                />
              </div>
            </details>
          )}
          <section className="card"><h2 className="mb-4 font-bold">Edit event</h2><EventForm action={updateEvent.bind(null, e.id)} e={e} submit="Save changes" /></section>
          <section className="card !border-bad/40"><h2 className="font-bold">Delete event</h2><p className="mb-3 mt-1 text-sm text-muted">Removes the event and all its registrations. To keep history, cancel it instead.</p><form action={deleteEvent.bind(null, e.id)}><ConfirmButton message="Delete this event and all registrations?" className="btn btn-danger btn-sm">Delete event</ConfirmButton></form></section>
        </aside>
      </div>
    </>
  );
}
