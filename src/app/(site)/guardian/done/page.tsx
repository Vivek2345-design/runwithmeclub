import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Thank you", robots: { index: false, follow: false } };

export default async function GuardianDonePage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const refused = (await searchParams).result === "refused";
  return (
    <div className="container-x max-w-2xl py-14">
      <h1 className="text-3xl font-extrabold">Thank you</h1>
      <p className="mt-3 text-muted">{refused ? "The account and the information in it have been deleted." : "Your consent is recorded. Their member area is now open."}</p>
      <p className="mt-6"><Link href="/" className="btn btn-primary">Visit the club</Link></p>
    </div>
  );
}
