import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { requireMember } from "@/lib/member-guard";
import { needsStravaConnection } from "@/lib/strava-gate";

// Every member page except Profile and Connect Strava lives under this layout.
export default async function GatedLayout({ children }: { children: React.ReactNode }) {
  const user = await requireMember();
  if (needsStravaConnection(user, env.requireStrava)) redirect("/connect-strava");
  return children;
}
