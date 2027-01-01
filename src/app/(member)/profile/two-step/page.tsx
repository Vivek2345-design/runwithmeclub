import type { Metadata } from "next";
import { TwoStepPanel } from "@/components/TwoStepPanel";
import { Flash, PageHeader } from "@/components/ui";
import { BRAND } from "@/lib/brand";
import { env } from "@/lib/env";
import { enrollmentSecret } from "@/lib/mfa";
import { qrPath } from "@/lib/qr";
import { isStaff, requireUser } from "@/lib/session";
import { otpauthUri } from "@/lib/totp";

export const metadata: Metadata = { title: "Two-step sign-in" };
export const dynamic = "force-dynamic";

export default async function TwoStepPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await requireUser("/profile/two-step");
  const sp = await searchParams;
  const secret = await enrollmentSecret(user);
  const uri = secret ? otpauthUri(secret, user.email, BRAND) : "";
  return (
    <>
      <PageHeader title="Two-step sign-in" back={{ href: "/profile", label: "Profile" }} />
      <Flash ok={sp.ok} error={sp.error} />
      <TwoStepPanel
        enabled={Boolean(user.totpEnabledAt)}
        codesLeft={user.recoveryHashes.length}
        canTurnOff={!(env.requireStaffTwoStep && isStaff(user))}
        setup={secret ? { secret, uri, ...qrPath(uri) } : null}
      />
    </>
  );
}
