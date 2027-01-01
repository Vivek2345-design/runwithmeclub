import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton, SubmitButton } from "@/components/client";
import { AutoRefresh } from "@/components/AutoRefresh";
import { PayButton } from "@/components/PayButton";
import { RazorpayButton } from "@/components/RazorpayButton";
import { Flash, Steps, Tick } from "@/components/ui";
import { db } from "@/lib/db";
import { entriesOpen } from "@/lib/entries";
import { env } from "@/lib/env";
import { fmtDate, fmtDateLong, fmtTime, inr } from "@/lib/format";
import { cancelEntry, rejoin } from "../../register-actions";

export const metadata: Metadata = { title: "Your registration", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function RegisteredPage({ params, searchParams }: { params: Promise<{ slug: string; token: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { slug, token } = await params;
  const sp = await searchParams;
  const x = await db.eventEntry.findUnique({ where: { token }, include: { event: true } });
  if (!x || x.event.slug !== slug) notFound();
  const e = x.event;
  const cancelled = x.status !== "CONFIRMED";
  // With a compulsory fee, submitting the form is not yet a registration: the money is.
  const awaiting = !cancelled && e.addonRequired && !x.addonPaid;
  // Payments stop with registration: the admin shut it, the closing date passed, or the event is no longer on.
  const taking = e.status === "PUBLISHED" && (e.registrationClosesAt ?? e.startsAt) > new Date();
  const payable = !cancelled && Boolean(e.addonLabel) && !x.addonPaid && taking;
  const shut = awaiting && !taking;
  // Without a gateway, fall back to the event's payment link. Those payments are confirmed by the organisers.
  const button = payable && !env.paymentsEnabled ? e.addonButtonId : null;
  const link = payable && !env.paymentsEnabled && !button ? e.addonPaymentLink : null;
  const canPay = payable && env.paymentsEnabled;
  const steps = e.addonRequired ? ["Details", "Payment", "Confirmed"] : ["Details", "Confirmed"];

  return (
    <div className="container-x max-w-xl py-12">
      <Flash ok={(awaiting && !shut) || sp.ok !== "pay_to_confirm" ? sp.ok : undefined} error={sp.error} />
      {/* Checks for the payment confirmation so the page updates by itself. */}
      <AutoRefresh active={awaiting} />
      <div className="card">
        {!cancelled && !shut && <div className="mb-5"><Steps steps={steps} current={awaiting ? 1 : steps.length} /></div>}
        {!cancelled && !awaiting && <span className="pop mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-good/15 text-good"><Tick size={34} circle={false} /></span>}
        <p className="eyebrow">{cancelled ? "Cancelled" : shut ? "Registration closed" : awaiting ? "Last step: payment" : "You're registered"}</p>
        <h1 className="mt-1 text-2xl font-extrabold">{e.title}</h1>
        <p className="mt-2 text-sm text-muted">{fmtDateLong(e.startsAt)}, {fmtTime(e.startsAt)} IST<br />{e.location}</p>
        {e.mapUrl && <a href={e.mapUrl} target="_blank" rel="noopener noreferrer" className="mt-1 text-sm font-semibold text-brand inline-flex min-h-6 items-center">Open in Google Maps</a>}
        <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
          {([["Name", x.name], ["Email", x.email], ["Mobile", x.phone], ...(x.dateOfBirth ? [["Date of birth", fmtDate(x.dateOfBirth)]] : []), ["Gender", x.gender], ...(e.categoryLabel ? [["Distance", e.categoryLabel]] : []), ...(x.emergencyName ? [["Emergency contact", `${x.emergencyName}, ${x.emergencyPhone}`]] : [])]).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
        </dl>
        {e.addonLabel && !cancelled && (
          <div className="mt-4 border-t border-line pt-4">
            <p className="mb-2 text-sm"><b>{e.addonLabel}:</b> {x.addonPaid ? "paid ✓" : `${inr(e.addonPriceInr)}${e.addonRequired ? "" : x.addon ? ", not paid yet" : " (optional)"}`}</p>
            {shut && <p className="text-sm text-muted">Registration has closed, so this sign-up wasn&rsquo;t completed. If money left your account, please contact us.</p>}
            {/* Stays mounted after paying, so the button can turn into a tick before it goes. */}
            {env.paymentsEnabled && <PayButton available={Boolean(canPay)} preload={env.paymentGateway === "RAZORPAY"} purchase={{ kind: "ADDON", token }} label={awaiting ? `Pay ${inr(e.addonPriceInr)} and register` : `Pay ${inr(e.addonPriceInr)}`} autoStart={awaiting && !shut && sp.ok === "pay_to_confirm"} />}
            {canPay && awaiting && <p className="mt-2 text-xs text-muted">UPI, cards and net banking, secured by Razorpay. Your place is confirmed as soon as the payment goes through.</p>}
            {button && (
              <>
                <RazorpayButton buttonId={button} />
                <p className="mt-2 text-xs text-muted">In the payment window, use the same email and mobile number as above so we can match your payment. Already paid? Don&rsquo;t pay again: refresh this page in a minute. If it still says not paid, the organisers will confirm it.</p>
              </>
            )}
            {link && (
              <>
                <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-primary w-full">Pay {inr(e.addonPriceInr)}</a>
                <p className="mt-2 text-xs text-muted">On the payment page, use the same name, email and mobile number as above so we can match your payment. This page shows &ldquo;paid&rdquo; after the organisers confirm it.</p>
              </>
            )}
            {taking && !x.addonPaid && !env.paymentsEnabled && !link && !button && x.addon && <p className="text-xs text-muted">Online payment isn&rsquo;t switched on yet. Please pay the organisers.</p>}
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/events/${e.slug}`} className="btn" transitionTypes={["nav-back"]}>Back to event</Link>
        {!cancelled && !awaiting && e.startsAt > new Date() && <form action={cancelEntry.bind(null, token)}><ConfirmButton message="Cancel your registration? A paid add-on is not refunded automatically.">Cancel registration</ConfirmButton></form>}
        {cancelled && entriesOpen(e) && <form action={rejoin.bind(null, token)}><SubmitButton className="btn btn-primary" pendingText="One moment…">Register again</SubmitButton></form>}
      </div>
    </div>
  );
}
