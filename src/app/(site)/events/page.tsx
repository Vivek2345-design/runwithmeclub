import type { Metadata } from "next";
import Link from "next/link";
import { EventCard } from "@/components/EventCard";
import { GlideTabs } from "@/components/motion";
import { EmptyState, SectionHeading } from "@/components/ui";
import { PUBLIC_STATUSES } from "@/lib/event-status";
import { EVENT_TYPES } from "@/lib/format";
import { pastEvents, upcomingEvents } from "@/lib/queries";

export const metadata: Metadata = { title: "Events", description: "Group runs, races, workshops and socials. Find your next run with RunWithMeClub.", alternates: { canonical: "/events" } };
export const dynamic = "force-dynamic";

/** Past events listed under the upcoming ones; the rest are a click away. */
const PAST_SHOWN = 6;

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ type?: string; past?: string }> }) {
  const sp = await searchParams;
  const past = sp.past === "1";
  const type = sp.type && EVENT_TYPES[sp.type] ? sp.type : undefined;
  const [events, recent] = await Promise.all([
    past ? pastEvents(60, { type, statuses: PUBLIC_STATUSES }) : upcomingEvents(60, type),
    past ? [] : pastEvents(PAST_SHOWN + 1, { type }),
  ]);
  const q = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ type, past: past ? "1" : undefined, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/events${p.size ? `?${p}` : ""}`;
  };
  return (
    <div className="container-x py-14">
      <SectionHeading as="h1" eyebrow="Events" title={past ? "Past events" : "Upcoming events"} text={past ? "Runs, races and socials we've done together." : "Register in one tap. If an event is full, join the waitlist and we'll move you up when a spot opens."} />
      <div className="mb-8 mt-8 flex flex-wrap items-center gap-2">
        <GlideTabs label="Type of event" active={type ?? "all"} tabs={[{ id: "all", href: q({ type: undefined }), label: "All" }, ...Object.entries(EVENT_TYPES).map(([k, v]) => ({ id: k, href: q({ type: k }), label: v.label }))]} />
        {past && (
          <>
            <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
            <Link href={q({ past: undefined })} scroll={false} className="btn btn-ghost btn-sm">Show upcoming</Link>
          </>
        )}
      </div>
      {events.length === 0 ? (
        <EmptyState title="No events here yet" text="Try another filter, or check back soon for new runs." />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{events.map((e) => <EventCard key={e.id} e={e} />)}</div>
      )}
      {recent.length > 0 && (
        <section aria-labelledby="past-events" className="mt-16 border-t border-line pt-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="past-events" className="text-2xl font-extrabold">Past events</h2>
            {recent.length > PAST_SHOWN && <Link href={q({ past: "1" })} className="btn btn-sm">All past events</Link>}
          </div>
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{recent.slice(0, PAST_SHOWN).map((e) => <EventCard key={e.id} e={e} />)}</div>
        </section>
      )}
    </div>
  );
}
