import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/client";
import { Field, Flash } from "@/components/ui";
import { pendingSecondStep } from "@/lib/session";
import { verifyTwoStep } from "../../actions";

export const metadata: Metadata = { title: "Two-step sign-in", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await pendingSecondStep())) redirect("/login?error=two_step_expired");
  const sp = await searchParams;
  return (
    <>
      <h1 className="text-3xl font-extrabold">Enter your code</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Open your authenticator app and type the six digits shown for RunWithMeClub.</p>
      <Flash error={sp.error} />
      <form action={verifyTwoStep} className="space-y-4">
        <Field label="Code" htmlFor="code" hint="Lost your phone? Type one of your recovery codes instead.">
          <input id="code" name="code" className="input" required minLength={6} maxLength={20} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} autoFocus />
        </Field>
        <SubmitButton className="btn btn-primary w-full" pendingText="Checking…">Verify</SubmitButton>
      </form>
      <p className="mt-5 text-center text-xs text-muted"><Link href="/login" className="underline">Start again</Link></p>
    </>
  );
}
