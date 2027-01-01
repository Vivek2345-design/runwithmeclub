import { Logo } from "@/components/Logo";
import { NewEventPopupLoader } from "@/components/NewEventPopupLoader";
import { AppFrame, type NavItem } from "@/components/client";
import { PageSlide } from "@/components/motion";
import { Sidebar } from "@/components/Sidebar";
import { awaitingGuardian } from "@/lib/member-guard";
import { requireUser } from "@/lib/session";

const ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", exact: true },
  { href: "/activities", label: "Activities", icon: "activity" },
  { href: "/plan", label: "My plan", icon: "plan" },
  { href: "/calendar", label: "Calendar", icon: "calendar" },
  { href: "/my-events", label: "My events", icon: "events" },
  { href: "/challenges", label: "Challenges", icon: "trophy" },
  { href: "/goals", label: "Goals", icon: "target" },
  { href: "/records", label: "Records", icon: "medal" },
  { href: "/community", label: "Announcements", icon: "megaphone" },
  { href: "/profile", label: "Profile", icon: "user" },
];

/** All that is open to someone under 18 while a parent or guardian has not answered. */
const WAITING: NavItem[] = [
  { href: "/guardian-pending", label: "Consent", icon: "shield" },
  { href: "/profile", label: "Profile", icon: "user" },
];

export default async function MemberLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const waiting = await awaitingGuardian(user);
  return (
    <AppFrame sidebar={<Sidebar user={user} items={waiting ? WAITING : ITEMS} area="member" />} topLabel={<Logo size={40} />}>
      <PageSlide>{children}</PageSlide>
      {/* Outside the page slide, so it is not shown afresh on every page. */}
      {!waiting && <NewEventPopupLoader />}
    </AppFrame>
  );
}
