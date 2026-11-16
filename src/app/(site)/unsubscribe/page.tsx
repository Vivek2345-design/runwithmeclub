import type { Metadata } from "next";
import Link from "next/link";
import { SubmitButton } from "@/components/client";
import { verifyUnsubToken } from "@/lib/unsub";
import { unsubscribeEvents } from "./actions";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false, follow: false } };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ u?: string; t?: string; done?: string; error?: string }> }) {
  const sp = await searchParams;
  const valid = Boolean(sp.u && sp.t && verifyUnsubToken(sp.u, sp.t));
  return (
    <div className="container-x max-w-lg py-20 text-center">
      {sp.done ? (
        <>
          <h1 className="text-3xl font-extrabold">You&rsquo;re unsubscribed</h1>
          <p className="mt-3 text-muted">You won&rsquo;t get club emails any more. You can switch them back on any time in your Profile.</p>
          <Link href="/" className="btn mt-6">Back to the site</Link>
        </>
      ) : valid ? (
        <>
          <h1 className="text-3xl font-extrabold">Stop event emails?</h1>
          <p className="mt-3 text-muted">You&rsquo;ll no longer get club emails such as new events, announcements and group messages. Account emails such as password resets will still be sent.</p>
          <form action={unsubscribeEvents.bind(null, sp.u!, sp.t!)} className="mt-6"><SubmitButton className="btn btn-primary">Yes, unsubscribe me</SubmitButton></form>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-extrabold">This link isn&rsquo;t valid</h1>
          <p className="mt-3 text-muted">You can manage email preferences from your Profile after logging in.</p>
          <Link href="/profile" className="btn btn-primary mt-6">Go to Profile</Link>
        </>
      )}
    </div>
  );
}
