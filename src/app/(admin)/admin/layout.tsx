import { Logo } from "@/components/Logo";
import { AppFrame, type NavItem } from "@/components/client";
import { PageSlide } from "@/components/motion";
import { Sidebar } from "@/components/Sidebar";
import { db } from "@/lib/db";
import { can, type Permission } from "@/lib/permissions";
import { requireStaff } from "@/lib/session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  const unread = can(user, "inbox") ? await db.contactMessage.count({ where: { status: "NEW" } }) : 0;
  const all: (NavItem & { needs: Permission })[] = [
    { href: "/admin", label: "Overview", icon: "dashboard", exact: true, needs: "overview" },
    { href: "/admin/members", label: "Members", icon: "users", needs: "members.view" },
    { href: "/admin/events", label: "Events", icon: "events", needs: "events" },
    { href: "/admin/workouts", label: "Training plans", icon: "plan", needs: "training" },
    { href: "/admin/groups", label: "Pace groups", icon: "flame", needs: "training" },
    { href: "/admin/challenges", label: "Challenges", icon: "trophy", needs: "community" },
    { href: "/admin/announcements", label: "Announcements", icon: "megaphone", needs: "community" },
    { href: "/admin/payments", label: "Payments", icon: "payments", needs: "payments.view" },
    { href: "/admin/email", label: "Send email", icon: "send", needs: "email" },
    { href: "/admin/messages", label: "Messages", icon: "mail", badge: unread, needs: "inbox" },
    { href: "/admin/system", label: "System", icon: "settings", needs: "system" },
    { href: "/admin/activity", label: "Activity log", icon: "shield", needs: "audit" },
  ];
  // Only what this role may open; each page checks again on the server.
  const items: NavItem[] = all.filter((item) => can(user, item.needs)).map(({ href, label, icon, exact, badge }) => ({ href, label, icon, exact, badge }));
  return (
    <AppFrame sidebar={<Sidebar user={user} items={items} area="admin" />} topLabel={<Logo size={40} />}>
      <PageSlide>{children}</PageSlide>
    </AppFrame>
  );
}
