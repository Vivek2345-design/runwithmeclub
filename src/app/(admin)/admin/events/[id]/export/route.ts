import { toCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import { getUser, isStaff } from "@/lib/session";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getUser();
  if (!me || !isStaff(me)) return new Response("Forbidden", { status: 403 });
  const e = await db.event.findUnique({ where: { id: (await params).id }, include: { registrations: { where: { status: { in: ["GOING", "WAITLIST"] } }, orderBy: { createdAt: "asc" }, include: { user: true } } } });
  if (!e) return new Response("Not found", { status: 404 });
  if (e.openForm) {
    const entries = await db.eventEntry.findMany({ where: { eventId: e.id, ...(e.addonRequired ? { addonPaid: true } : {}) }, orderBy: { createdAt: "asc" } });
    const body = toCsv([
      ["Name", "Email", "Mobile", "Date of birth", "Gender", "Emergency contact", "Emergency number", "Opted add-on", "Add-on paid", "Status", "Registered at"],
      ...entries.map((x) => [x.name, x.email, x.phone, x.dateOfBirth?.toISOString().slice(0, 10), x.gender, x.emergencyName, x.emergencyPhone, x.addon ? "Yes" : "No", x.addonPaid ? "Yes" : "No", x.status, x.createdAt.toISOString()]),
    ]);
    return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${e.slug}-registrations.csv"` } });
  }
  const csv = toCsv([
    ["Name", "Email", "Phone", "T-shirt size", "Emergency contact", "Status", "Registered at", "Checked in"],
    ...e.registrations.map((r) => [r.user.name, r.user.email, r.user.phone, r.user.tshirtSize, r.user.emergencyContact, r.status, r.createdAt.toISOString(), r.checkedInAt?.toISOString() ?? ""]),
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${e.slug}-attendees.csv"` } });
}
