import { CalendarPlus, Clock, ExternalLink, IndianRupee, MapPin, Route, Users } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ViewTransition, cache } from "react";
import { StickyCta } from "@/components/motion";
import { Avatar, Flash } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import { PayButton } from "@/components/PayButton";
import { OpenRegistrationForm } from "@/components/OpenRegistrationForm";
import { entriesOpen, gendersFor } from "@/lib/entries";
import { RUNNING_STATUSES } from "@/lib/event-status";
import { registerForEvent } from "./register-actions";
import { isEnabled } from "@/lib/flags";
import { db } from "@/lib/db";
import { PRIVATE_NAME } from "@/lib/queries";
import { env } from "@/lib/env";
import { EVENT_TYPES, fmtDateLong, fmtDateShort, fmtTime, inr, publicName } from "@/lib/format";
import { hasPaidForEvent } from "@/lib/payments";
import { getUser } from "@/lib/session";
import { cancelRsvp, rsvp } from "../actions";

export const dynamic = "force-dynamic";

// generateMetadata and the page both need the event; React's cache makes that one query for each request.
const load = cache((slug: string) => db.event.findUnique({ where: { slug } }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const e = await load((await params).slug);
  if (!e || e.status === "DRAFT") return { title: "Event not found" };
  return { title: e.title, description: e.description.slice(0, 155), alternates: { canonical: `/events/${e.slug}` }, ...(e.bannerUrl ? { openGraph: { title: e.title, images: [new URL(e.bannerUrl, env.appUrl).toString()] } } : {}) };
}

export default async function EventPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const [e, user] = await Promise.all([load(slug), getUser()]);
  if (!e || e.status === "DRAFT") notFound();

  const past = e.startsAt.getTime() < Date.now();
  const open = e.status === "PUBLISHED" && !past;
  // Still going ahead, even if registration is shut: people who are in can see their place and add it to a calendar.
  const upcoming = RUNNING_STATUSES.includes(e.status) && !past;
  const shut = e.status === "CLOSED" && !past;
  const t = EVENT_TYPES[e.type] ?? EVENT_TYPES.GROUP_RUN;
  // Open registration: a form on this page, no account. Names of people signing up this way are never listed.
  const form = e.openForm && !e.registrationUrl;
  // Members register with their club account on everything else that isn't an outside sign-up page.
  const club = !e.registrationUrl && !form;
  const [counts, faces, mine, paid, taken] = await Promise.all([
    club ? db.registration.groupBy({ by: ["status"], where: { eventId: e.id, status: { in: ["GOING", "WAITLIST"] } }, _count: { _all: true } }) : [],
    club ? db.registration.findMany({ where: { eventId: e.id, status: "GOING" }, orderBy: { createdAt: "asc" }, take: 30, select: { id: true, user: { select: { id: true, name: true, showOnBoards: true } } } }) : [],
    club && user ? db.registration.findUnique({ where: { eventId_userId: { eventId: e.id, userId: user.id } }, select: { status: true } }) : null,
    env.paymentsEnabled && e.priceInr > 0 && user ? hasPaidForEvent(user.id, e.id) : false,
    form ? db.eventEntry.count({ where: { eventId: e.id, status: "CONFIRMED", ...(e.addonRequired ? { addonPaid: true } : {}) } }) : 0,
  ]);
  const goingCount = counts.find((c) => c.status === "GOING")?._count._all ?? 0;
  const waitCount = counts.find((c) => c.status === "WAITLIST")?._count._all ?? 0;
  const full = e.capacity !== null && goingCount >= e.capacity;
  // With online payment on, a paid event needs a payment first (unless this member already paid and later cancelled).
  const needsPayment = env.paymentsEnabled && e.priceInr > 0 && !paid;
  const formOpen = form && entriesOpen(e);
  const formFull = form && e.capacity !== null && taken >= e.capacity;
  // Where the register bar that follows the reader down the page should lead.
  const registerHref = formOpen && !formFull ? "#register" : open && e.registrationUrl ? e.registrationUrl : null;
  const fee = form && e.addonRequired ? e.addonPriceInr : e.priceInr;
  const razorpay = env.paymentGateway === "RAZORPAY";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: e.title,
    startDate: e.startsAt.toISOString(),
    ...(e.endsAt ? { endDate: e.endsAt.toISOString() } : {}),
    eventStatus: e.status === "CANCELLED" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: e.location },
    description: e.description,
    // Only offered to search engines while sign-ups are actually being taken.
    ...(open ? { offers: { "@type": "Offer", price: e.priceInr, priceCurrency: "INR", url: e.registrationUrl ?? `${env.appUrl}/events/${e.slug}` } } : {}),
    organizer: { "@type": "Organization", name: "RunWithMeClub", url: env.appUrl },
  };

  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div id="event-heading">
      {e.bannerUrl ? (
        <div className="container-x pt-6">
          <Link href="/events" transitionTypes={["nav-back"]} className="draw-link text-sm text-muted hover:text-ink">&larr; All events</Link>
          {(e.status === "CANCELLED" || past || shut) && <span className="badge badge-warn ml-3">{e.status === "CANCELLED" ? "Cancelled" : past ? "Past event" : "Registration closed"}</span>}
          {/* The banner carries the title and date, so it stands in for the heading block. Shown whole, never cropped. */}
          <h1 className="sr-only">{e.title}, {fmtDateLong(e.startsAt)}, {fmtTime(e.startsAt)}</h1>
          <ViewTransition name={`event-${e.slug}`} share="grow" default="none">
            {/* Banners stored with the site are resized for the visitor's screen, so phones download much less. */}
            {e.bannerUrl.startsWith("/banners/") ? (
              <Image src={e.bannerUrl} alt={`${e.title} banner`} width={1672} height={941} sizes="(min-width: 1152px) 1104px, 100vw" loading="eager" fetchPriority="high" className="mt-3 h-auto w-full rounded-2xl" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={e.bannerUrl} alt={`${e.title} banner`} className="mt-3 h-auto w-full rounded-2xl" fetchPriority="high" />
            )}
          </ViewTransition>
        </div>
      ) : (
        <ViewTransition name={`event-${e.slug}`} share="grow" default="none">
          <div className="relative overflow-hidden text-white" style={{ background: `linear-gradient(135deg, hsl(${e.hue} 85% 48%), hsl(${(e.hue + 40) % 360} 75% 30%))` }}>
            {/* Keeps the white title readable whatever colour the admin picked. */}
            <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/50 to-black/25" aria-hidden="true" />
            <svg className="absolute inset-0 h-full w-full opacity-20" viewBox="0 0 800 240" preserveAspectRatio="none" aria-hidden="true"><path d="M-20 200 C 150 40, 250 260, 420 120 S 680 20, 840 130" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></svg>
            <div className="container-x relative py-14">
              <Link href="/events" transitionTypes={["nav-back"]} className="draw-link text-sm text-white hover:text-white">&larr; All events</Link>
              <div className="mt-4 flex flex-wrap items-center gap-2"><span className="badge !bg-black/55 !text-white backdrop-blur">{t.label}</span>{e.status === "CANCELLED" && <span className="badge !bg-black/55 !text-white">Cancelled</span>}{past && e.status !== "CANCELLED" && <span className="badge !bg-black/55 !text-white">Past event</span>}{shut && <span className="badge !bg-black/55 !text-white">Registration closed</span>}</div>
              <h1 className="mt-3 max-w-3xl text-4xl font-extrabold sm:text-5xl">{e.title}</h1>
              <p className="mt-3 text-lg text-white">{fmtDateLong(e.startsAt)} &middot; {fmtTime(e.startsAt)}</p>
            </div>
          </div>
        </ViewTransition>
      )}
      </div>

      <div className="container-x grid grid-cols-1 gap-8 py-10 lg:grid-cols-[1fr_22rem]">
        <div>
          <Flash ok={sp.ok} error={sp.error} />
          <h2 className="text-xl font-bold">About this event</h2>
          <p className="mt-3 whitespace-pre-line leading-7 text-muted">{e.description}</p>

          {/* External sign-up events are registered elsewhere, so there is no real attendee list or count. */}
          {e.mapUrl && <a href={e.mapUrl} target="_blank" rel="noopener noreferrer" className="btn mt-4"><MapPin size={16} /> Open in Google Maps</a>}
          {form && (
            <section id="register" className="card target-glow mt-10 scroll-mt-24">
              <h2 className="mb-1 text-xl font-bold">{!formOpen ? "Registration" : e.addonRequired ? "Register" : "Register for free"}</h2>
              {formOpen && e.registrationClosesAt && <p className="mb-4 text-sm text-muted">Registrations close on {fmtDateLong(e.registrationClosesAt)} or when slots are filled.</p>}
              {formOpen && !formFull ? (
                <OpenRegistrationForm action={registerForEvent.bind(null, e.id)} genders={gendersFor(e)} askDob={e.askDob || Boolean(e.minAge)} askEmergency={e.askEmergency} category={e.categoryLabel} addonRequired={e.addonRequired} addonLabel={e.addonLabel} addonPrice={e.addonPriceInr} waiver={e.waiver} canPayOnline={env.paymentsEnabled || Boolean(e.addonPaymentLink || e.addonButtonId)} preloadCheckout={razorpay && e.addonRequired} guardianConsent={await isEnabled("guardian_consent")}
                  defaults={{ name: user?.name, email: user?.email, phone: user?.phone ?? undefined }} />
              ) : <p className="text-sm font-semibold text-warn">{formFull ? "All slots are filled." : "Registration is closed."}</p>}
            </section>
          )}
          {club && (open || goingCount > 0) && (
            <>
          <h2 className="mt-10 text-xl font-bold">{past ? "Who went" : "Who\u2019s going"} ({goingCount})</h2>
          {goingCount === 0 ? (
            <p className="mt-3 text-sm text-muted">Be the first to register.</p>
          ) : (
            <ul className="mt-4 flex flex-wrap gap-3">
              {faces.map((r) => {
                const named = r.user.showOnBoards || r.user.id === user?.id;
                return <li key={r.id} className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3 text-sm"><Avatar name={named ? r.user.name : PRIVATE_NAME} size={26} />{named ? publicName(r.user.name) : PRIVATE_NAME}</li>;
              })}
              {goingCount > faces.length && <li className="self-center text-sm text-muted">+{goingCount - faces.length} more</li>}
            </ul>
          )}
            </>
          )}
        </div>

        <aside className="space-y-4">
          <div className="card space-y-4">
            <ul className="space-y-3 text-sm">
              <li className="flex gap-3"><Clock size={18} className="mt-0.5 shrink-0 text-brand" /><span>{fmtDateLong(e.startsAt)}<br /><span className="text-muted">{fmtTime(e.startsAt)}{e.endsAt ? ` to ${fmtTime(e.endsAt)}` : ""} IST</span></span></li>
              <li className="flex gap-3"><MapPin size={18} className="mt-0.5 shrink-0 text-brand" /><span>{e.location}</span></li>
              {e.categoryLabel ? <li className="flex gap-3"><Route size={18} className="mt-0.5 shrink-0 text-brand" /><span>{e.categoryLabel}</span></li> : null}
              {e.distanceKm ? <li className="flex gap-3"><Route size={18} className="mt-0.5 shrink-0 text-brand" /><span>{e.distanceKm} km</span></li> : null}
              {e.minAge ? <li className="flex gap-3"><Users size={18} className="mt-0.5 shrink-0 text-brand" /><span>Minimum age: {e.minAge} years</span></li> : null}
              <li className="flex gap-3"><IndianRupee size={18} className="mt-0.5 shrink-0 text-brand" /><span>{inr(e.priceInr)}</span></li>
              {form ? (
                e.capacity ? <li className="flex gap-3"><Users size={18} className="mt-0.5 shrink-0 text-brand" /><span>{e.capacity} slots</span></li> : null
              ) : e.registrationUrl ? (
                e.capacity ? <li className="flex gap-3"><Users size={18} className="mt-0.5 shrink-0 text-brand" /><span>{e.capacity} places</span></li> : null
              ) : (
                <li className="flex gap-3"><Users size={18} className="mt-0.5 shrink-0 text-brand" /><span>{goingCount}{e.capacity ? ` of ${e.capacity}` : ""} {past ? "went" : "going"}{waitCount > 0 && <span className="text-muted"> &middot; {waitCount} waitlisted</span>}</span></li>
              )}
            </ul>

            {open && e.registrationUrl && (
              <div className="border-t border-line pt-4">
                {/* External sign-up (e.g. a form or payment page). Opens in a new tab; noopener keeps that page from controlling this one. */}
                <a href={e.registrationUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary w-full">Register now <ExternalLink size={16} /></a>
                <p className="mt-2 text-center text-xs text-muted">You&rsquo;ll complete registration on another page.</p>
              </div>
            )}
            {formOpen && !formFull && <div className="border-t border-line pt-4"><a href="#register" className="btn btn-primary w-full">Register now</a></div>}
            {upcoming && club && (open || (mine && mine.status !== "CANCELLED")) && (
              <div className="border-t border-line pt-4">
                {!user ? (
                  <Link href={`/login?next=${encodeURIComponent(`/events/${e.slug}`)}`} className="btn btn-primary w-full">Log in to register</Link>
                ) : mine && mine.status !== "CANCELLED" ? (
                  <div className="space-y-2">
                    <p className="rounded-xl bg-good/10 px-3 py-2 text-center text-sm font-semibold text-good">{mine.status === "GOING" ? "You're going" : "You're on the waitlist"}</p>
                    <form action={cancelRsvp.bind(null, e.id, "event")}><SubmitButton className="btn w-full">Cancel my spot</SubmitButton></form>
                  </div>
                ) : (
                  needsPayment ? (
                    full ? <p className="rounded-xl bg-warn/10 px-3 py-2 text-center text-sm font-semibold text-warn">This event is full</p>
                    : <PayButton preload={razorpay} purchase={{ kind: "EVENT", eventId: e.id }} label={`Pay ${inr(e.priceInr)} and register`} />
                  ) : <form action={rsvp.bind(null, e.id, "event")}><SubmitButton className="btn btn-primary w-full" pendingText="Registering…">{full ? "Join the waitlist" : "Register now"}</SubmitButton></form>
                )}
              </div>
            )}
            {!open && <p className="border-t border-line pt-4 text-sm text-muted">{e.status === "CANCELLED" ? "This event has been cancelled." : "Registration is closed for this event."}</p>}
          </div>
          {upcoming && <a href={`/events/${e.slug}/calendar.ics`} className="btn w-full"><CalendarPlus size={17} /> Add to calendar</a>}
        </aside>
      </div>

      {registerHref && (
        <StickyCta after="#event-heading" hideOn="#register, footer">
          <div className="container-x flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{e.title}</p>
              <p className="truncate text-xs text-muted">{fmtDateShort(e.startsAt)} &middot; {inr(fee)}</p>
            </div>
            <a href={registerHref} {...(registerHref.startsWith("#") ? {} : { target: "_blank", rel: "noopener noreferrer" })} className="btn btn-primary shrink-0">Register</a>
          </div>
        </StickyCta>
      )}
    </div>
  );
}
