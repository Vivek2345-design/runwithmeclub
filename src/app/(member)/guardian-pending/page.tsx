import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/(auth)/actions";
import { GuardianForm } from "@/components/GuardianForm";
import { Flash, PageHeader } from "@/components/ui";
import { CONTACT_EMAIL } from "@/lib/brand";
import { awaitingGuardian } from "@/lib/member-guard";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Waiting for consent" };
export const dynamic = "force-dynamic";

export default async function GuardianPendingPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await requireUser("/guardian-pending");
  if (!(await awaitingGuardian(user))) redirect("/dashboard");
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="Almost there" />
      <Flash ok={sp.ok} error={sp.error} />
      <section className="card max-w-xl space-y-4">
        <p className="text-sm">Because you are under 18, your member area opens once a parent or guardian agrees. {!user.guardianEmail ? "Tell us who to ask." : sp.error === "guardian_not_sent" ? <>We still need to reach <b>{user.guardianEmail}</b>.</> : <>We asked <b>{user.guardianEmail}</b>. Ask them to look in their inbox and spam folder.</>}</p>
        <GuardianForm from="/guardian-pending" name={user.guardianName} email={user.guardianEmail} />
        <p className="text-sm text-muted">You can <Link href="/profile" className="underline">view your profile</Link>, download your data or delete your account at any time. Questions: <a href={`mailto:${CONTACT_EMAIL}`} className="underline">{CONTACT_EMAIL}</a>.</p>
        <form action={logout}><button className="btn btn-sm">Log out</button></form>
      </section>
    </>
  );
}
