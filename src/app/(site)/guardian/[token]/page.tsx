import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmButton, SubmitButton } from "@/components/client";
import { Field, Flash } from "@/components/ui";
import { BRAND, CONTACT_EMAIL, LEGAL_ENTITY } from "@/lib/brand";
import { findGuardianRequest } from "@/lib/guardian";
import { ageOn } from "@/lib/member-fields";
import { giveConsent, refuse } from "./actions";

export const metadata: Metadata = { title: "Parental consent", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function GuardianPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const r = await findGuardianRequest(token);
  if (!r) {
    return (
      <div className="container-x max-w-2xl py-14">
        <h1 className="text-3xl font-extrabold">Link expired</h1>
        <p className="mt-3 text-muted">This link has been used, has expired or has been replaced by a newer one. The young person can send a new one from their account.</p>
      </div>
    );
  }
  const child = r.user;
  return (
    <div className="container-x max-w-2xl py-14">
      <h1 className="text-3xl font-extrabold">Your consent for {child.name}</h1>
      <p className="mt-3 text-muted">{child.name} ({child.email}{child.dateOfBirth ? `, ${ageOn(child.dateOfBirth)} years old` : ""}) has joined {BRAND}, a running club run by {LEGAL_ENTITY}, and gave your email address as their parent or guardian.</p>
      <Flash error={sp.error} />
      <section className="card mt-6 space-y-3 text-sm">
        <h2 className="text-base font-bold">What we keep about them</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Name, email, date of birth, phone number, address and T-shirt size.</li>
          <li>Runs and other workouts they record or import from Strava, including distance, time and heart rate if their device sends it.</li>
          <li>Event registrations and any fees paid.</li>
          <li>An emergency contact and notes from coaches, if given.</li>
        </ul>
        <h2 className="pt-2 text-base font-bold">How it is used</h2>
        <p className="text-muted">To run the club: training, events, safety and account messages. We don&rsquo;t sell it or use it for advertising. Their name is not shown on public leaderboards unless they choose that in their settings. Details are in the <Link href="/privacy" className="underline">Privacy Policy</Link> and <Link href="/terms" className="underline">Terms</Link>. Running carries a risk of injury; please make sure they are fit to take part.</p>
      </section>
      <form action={giveConsent.bind(null, token)} className="card mt-6 space-y-4">
        <Field label="Your full name" htmlFor="name"><input id="name" name="name" className="input" required minLength={2} maxLength={80} autoComplete="name" defaultValue={child.guardianName ?? ""} /></Field>
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" name="agree" required className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
          <span>I am the parent or lawful guardian of {child.name}, I am over 18, and I consent to them taking part in {BRAND} and to their information being used as described above.</span>
        </label>
        <SubmitButton pendingText="Saving…">I give my consent</SubmitButton>
      </form>
      <form action={refuse.bind(null, token)} className="mt-4">
        <ConfirmButton message={`Refuse consent? The account of ${child.name} and everything in it will be deleted for good.`}>I do not consent: delete the account</ConfirmButton>
      </form>
      <p className="mt-6 text-sm text-muted">You can withdraw consent or ask what we hold at any time by writing to <a href={`mailto:${CONTACT_EMAIL}`} className="underline">{CONTACT_EMAIL}</a>.</p>
    </div>
  );
}
