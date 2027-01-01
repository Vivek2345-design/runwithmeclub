import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmButton, SubmitButton } from "@/components/client";
import { EmailComposer } from "@/components/EmailComposer";
import { EmptyState, Field, Flash, PageHeader } from "@/components/ui";
import { audienceOptions } from "@/lib/campaign";
import { db } from "@/lib/db";
import { fmtDateShort } from "@/lib/format";
import { requirePermission } from "@/lib/session";
import { createGroup, deleteGroup } from "../actions";
import { sendEmailAction } from "../email-actions";

export const metadata: Metadata = { title: "Pace groups" };
export const dynamic = "force-dynamic";

export default async function GroupsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePermission("training");
  const sp = await searchParams;
  const [groups, options, emailed] = await Promise.all([
    db.group.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { members: true } } } }),
    audienceOptions(),
    db.emailCampaign.groupBy({ by: ["refId"], where: { kind: "GROUP" }, _max: { createdAt: true } }),
  ]);
  const lastEmailed = new Map(emailed.map((c) => [c.refId, c._max.createdAt]));
  return (
    <>
      <PageHeader title="Pace groups" description="Organise members by pace or purpose, then assign workouts to a whole group at once." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="grid gap-4 sm:grid-cols-2">
          {groups.length === 0 && <div className="sm:col-span-2"><EmptyState title="No groups yet" text="Create your first pace group, for example 'Easy 6:30/km'." /></div>}
          {groups.map((g) => (
            <div key={g.id} className="card" style={{ borderTop: `4px solid ${g.color}` }}>
              <div className="flex items-start justify-between gap-2"><h2 className="text-lg font-bold">{g.name}</h2><span className="badge">{g._count.members} members</span></div>
              {g.paceLabel && <p className="mt-1 text-sm font-semibold">{g.paceLabel}</p>}
              {g.description && <p className="mt-2 text-sm text-muted">{g.description}</p>}
              <div className="mt-4 flex gap-2"><Link href={`/admin/members?group=${g.id}`} className="btn btn-sm">View members</Link><form action={deleteGroup.bind(null, g.id)}><ConfirmButton message={`Delete the ${g.name} group? Members stay in the club but lose this group.`} className="btn btn-sm btn-ghost btn-danger">Delete</ConfirmButton></form></div>
              <details className="mt-3 rounded-xl border border-line">
                <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold">Email this group{lastEmailed.get(g.id) && <span className="ml-2 badge badge-good">Emailed {fmtDateShort(lastEmailed.get(g.id)!)}</span>}</summary>
                <div className="border-t border-line p-3">
                  <EmailComposer action={sendEmailAction} options={options} kind="GROUP" refId={g.id} returnTo="/admin/groups" defaults={{ audience: `group:${g.id}`, subject: `${g.name}: ` }} />
                </div>
              </details>
            </div>
          ))}
        </div>
        <section className="card h-fit">
          <h2 className="mb-4 font-bold">New group</h2>
          <form action={createGroup} className="space-y-4">
            <Field label="Name" htmlFor="name"><input id="name" name="name" className="input" required minLength={2} maxLength={50} placeholder="Easy Movers" /></Field>
            <Field label="Pace" htmlFor="paceLabel"><input id="paceLabel" name="paceLabel" className="input" maxLength={40} placeholder="6:30 to 7:30 /km" /></Field>
            <Field label="Description" htmlFor="description"><textarea id="description" name="description" className="input" rows={3} maxLength={300} /></Field>
            <Field label="Colour" htmlFor="color"><input id="color" name="color" type="color" defaultValue="#f2541b" className="h-10 w-full cursor-pointer rounded-lg border border-line bg-surface" /></Field>
            <SubmitButton>Create group</SubmitButton>
          </form>
        </section>
      </div>
    </>
  );
}
