// Who may do what in the admin area. One table, checked on the server by every admin page, action and download.

export const ROLES = ["MEMBER", "SUPPORT", "MODERATOR", "MARKETING", "FINANCE", "EVENT_MANAGER", "COACH", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  MEMBER: "Member",
  SUPPORT: "Customer support",
  MODERATOR: "Community moderator",
  MARKETING: "Marketing",
  FINANCE: "Finance",
  EVENT_MANAGER: "Event manager",
  COACH: "Coach",
  ADMIN: "Admin",
};

export const PERMISSIONS = [
  "overview", // the admin home page
  "members.view", // member list and profiles
  "members.edit", // pace group and private notes
  "members.export", // download the member list
  "members.manage", // roles, plans, suspension, deletion, password and two-step resets
  "events", // events, registrations, check-in, attendee downloads
  "training", // workouts and pace groups
  "community", // announcements and challenges
  "email", // send email to members
  "inbox", // contact messages and blocked senders
  "payments.view",
  "payments.manage", // re-check a payment, mark a fee as paid
  "system", // errors, page speed, background jobs and feature switches
  "audit", // the record of what staff did
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const GRANTS: Record<Role, readonly Permission[]> = {
  MEMBER: [],
  SUPPORT: ["overview", "members.view", "inbox"],
  MODERATOR: ["overview", "community", "inbox"],
  MARKETING: ["overview", "community", "email"],
  FINANCE: ["overview", "members.view", "payments.view", "payments.manage"],
  EVENT_MANAGER: ["overview", "events", "email", "payments.manage"],
  // Everything a coach could do before roles were split, so nobody loses access.
  COACH: ["overview", "members.view", "members.edit", "members.export", "events", "training", "community", "email", "inbox", "payments.view", "payments.manage"],
  ADMIN: PERMISSIONS,
};

const isRole = (role: string): role is Role => (ROLES as readonly string[]).includes(role);

export const isStaffRole = (role: string) => isRole(role) && role !== "MEMBER";

export const roleLabel = (role: string) => (isRole(role) ? ROLE_LABELS[role] : role);

export function can(user: { role: string }, permission: Permission): boolean {
  return isRole(user.role) && GRANTS[user.role].includes(permission);
}
