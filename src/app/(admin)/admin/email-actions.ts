"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { rateLimited } from "@/lib/auth";
import { isRecentDuplicate, resolveAudience, sendCampaign, siteUrl, type CampaignKind } from "@/lib/campaign";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

const schema = z.object({
  audience: z.string().min(2).max(80),
  subject: z.string().trim().min(3).max(150),
  message: z.string().trim().min(5).max(5000),
  kind: z.enum(["ANNOUNCEMENT", "EVENT", "GROUP", "CUSTOM"]),
  refId: z.string().max(40).optional(),
  returnTo: z.string().max(200).optional(),
});

/** Only ever send people back to an admin page on this site. */
const adminPath = (p?: string) => (p && /^\/admin(\/[A-Za-z0-9_-]+)*$/.test(p) ? p : "/admin/email");

/** The "email members" button: sends one message to an audience, records it, and returns to the page it was clicked on. */
export async function sendEmailAction(formData: FormData) {
  const staff = await requirePermission("email");
  const parsed = schema.safeParse(Object.fromEntries(formData));
  const back = adminPath(typeof formData.get("returnTo") === "string" ? String(formData.get("returnTo")) : undefined);
  if (!parsed.success) redirect(`${back}?error=invalid`);
  const d = parsed.data;

  // At most 10 mass emails per person per hour, so a slip can't spam the club or burn the email quota.
  if (rateLimited(`campaign:${staff.id}`, 10, 60 * 60 * 1000)) redirect(`${back}?error=email_limit`);

  const aud = await resolveAudience(d.audience, staff.id);
  if (!aud || aud.recipients.length === 0) redirect(`${back}?error=no_recipients`);
  if (d.audience !== "me" && (await isRecentDuplicate(staff.id, d.subject, aud.label))) redirect(`${back}?error=duplicate_email`);

  // Each kind gets a button that opens the relevant page.
  let cta: { label: string; url: string } | undefined;
  if (d.kind === "EVENT" && d.refId) {
    const e = await db.event.findUnique({ where: { id: d.refId }, select: { slug: true } });
    if (e) cta = { label: "View event", url: siteUrl(`/events/${e.slug}`) };
  } else if (d.kind === "ANNOUNCEMENT" && d.refId) {
    const a = await db.announcement.findUnique({ where: { id: d.refId }, select: { id: true, isPublic: true } });
    if (a) cta = { label: "Read the announcement", url: siteUrl(a.isPublic ? `/news/${a.id}` : "/community") };
  } else if (d.kind === "GROUP") {
    cta = { label: "Open your dashboard", url: siteUrl("/dashboard") };
  }

  await audit(staff, "email.campaign_sent", { type: "campaign" }, `"${d.subject}" to ${aud.label} (${aud.recipients.length})`);
  // Sent after the response so the page doesn't wait on the email provider; the result is logged under Admin > Email.
  void sendCampaign({ staffId: staff.id, kind: d.kind as CampaignKind, refId: d.refId, audience: d.audience, subject: d.subject, body: d.message, cta });
  redirect(`${back}?ok=email_sent`);
}
