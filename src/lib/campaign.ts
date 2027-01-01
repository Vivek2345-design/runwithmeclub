import { BRAND } from "./brand";
import { sendToMembers, type BulkPayload, type Outcome } from "./bulk";
import { db } from "./db";
import { env } from "./env";
import { layout, type Mail } from "./email";
import { enqueue, runJobNow, type Handlers } from "./jobs";
import { unsubUrl } from "./unsub";

export type Recipient = { id: string; name: string; email: string };
export type CampaignKind = "ANNOUNCEMENT" | "EVENT" | "GROUP" | "CUSTOM";
export type AudienceOption = { value: string; label: string; count: number };

// Mass emails go only to active members who haven't unsubscribed. "me" is the one exception: a test to the sender.
const OPTED_IN = { status: "ACTIVE", emailEvents: true } as const;
export const DUPLICATE_WINDOW_MS = 2 * 60 * 1000;

/** Audience keys: "me" | "all" | "group:<id>" | "event:<id>" (people registered as going). Returns null for anything unknown. */
export async function resolveAudience(key: string, staffId: string): Promise<{ label: string; recipients: Recipient[] } | null> {
  const select = { id: true, name: true, email: true } as const;
  if (key === "me") {
    const me = await db.user.findUnique({ where: { id: staffId }, select });
    return me ? { label: "Just me (test)", recipients: [me] } : null;
  }
  if (key === "all") return { label: "All members", recipients: await db.user.findMany({ where: OPTED_IN, select, orderBy: { createdAt: "asc" } }) };
  const [kind, id] = key.split(":");
  if (kind === "group" && id) {
    const g = await db.group.findUnique({ where: { id } });
    if (!g) return null;
    return { label: `Group: ${g.name}`, recipients: await db.user.findMany({ where: { ...OPTED_IN, groupId: id }, select, orderBy: { createdAt: "asc" } }) };
  }
  if (kind === "event" && id) {
    const e = await db.event.findUnique({ where: { id } });
    if (!e) return null;
    const regs = await db.registration.findMany({ where: { eventId: id, status: "GOING", user: OPTED_IN }, select: { user: { select } }, orderBy: { createdAt: "asc" } });
    return { label: `Registered for ${e.title}`, recipients: regs.map((r) => r.user) };
  }
  return null;
}

/** The choices shown in the composer's audience menu, each with how many people it would reach. */
export async function audienceOptions(opts: { eventId?: string } = {}): Promise<AudienceOption[]> {
  const [all, groups, perGroup, going] = await Promise.all([
    db.user.count({ where: OPTED_IN }),
    db.group.findMany({ orderBy: { name: "asc" } }),
    db.user.groupBy({ by: ["groupId"], where: { ...OPTED_IN, groupId: { not: null } }, _count: true }),
    opts.eventId ? db.registration.count({ where: { eventId: opts.eventId, status: "GOING", user: OPTED_IN } }) : Promise.resolve(null),
  ]);
  const counts = new Map(perGroup.map((g) => [g.groupId, g._count]));
  return [
    { value: "me", label: "Just me (send a test first)", count: 1 },
    { value: "all", label: "All members", count: all },
    ...(going !== null && opts.eventId ? [{ value: `event:${opts.eventId}`, label: "Only people registered for this event", count: going }] : []),
    ...groups.map((g) => ({ value: `group:${g.id}`, label: `Group: ${g.name}`, count: counts.get(g.id) ?? 0 })),
  ];
}

export function campaignMail(user: { id: string; name: string; email: string }, c: { subject: string; body: string; cta?: { label: string; url: string } }): Mail {
  const subject = c.subject.replace(/[\r\n]+/g, " ").trim();
  const body = `Hi ${user.name.split(" ")[0]},\n\n${c.body.trim()}`;
  const unsub = unsubUrl(user.id);
  const footer = `You're receiving this because you're a ${BRAND} member. Unsubscribe from club emails: ${unsub}`;
  return {
    to: user.email,
    subject,
    text: `${body}${c.cta ? `\n\n${c.cta.label}: ${c.cta.url}` : ""}\n\n${footer}`,
    html: layout(subject, body, c.cta, footer),
    headers: { "List-Unsubscribe": `<${unsub}>` },
  };
}

export const CAMPAIGN_JOB = "send-campaign";
type CampaignPayload = BulkPayload & { campaignId: string; test: boolean; subject: string; body: string; cta?: { label: string; url: string } };

async function deliver(payload: CampaignPayload, job: { id: string }): Promise<Outcome> {
  return sendToMembers(
    job,
    payload,
    async (ids) => {
      // Anyone who has unsubscribed since is left out. A test to yourself goes whatever your setting is.
      const members = await db.user.findMany({ where: { id: { in: ids }, ...(payload.test ? {} : OPTED_IN) }, select: { id: true, name: true, email: true }, orderBy: { createdAt: "asc" } });
      return members.map((u) => campaignMail(u, payload));
    },
    (outcome) => db.emailCampaign.updateMany({ where: { id: payload.campaignId }, data: outcome }),
  );
}

export const campaignHandlers: Handlers = { [CAMPAIGN_JOB]: deliver };

/** Sends the same message to everyone in an audience and records it. Returns null if the audience is unknown or empty. */
export async function sendCampaign(input: { staffId: string; kind: CampaignKind; refId?: string; audience: string; subject: string; body: string; cta?: { label: string; url: string } }) {
  const aud = await resolveAudience(input.audience, input.staffId);
  if (!aud || aud.recipients.length === 0) return null;
  const { campaignId, jobId } = await db.$transaction(async (tx) => {
    const campaign = await tx.emailCampaign.create({
      data: { createdById: input.staffId, kind: input.kind, refId: input.refId ?? null, audience: aud.label, subject: input.subject, body: input.body, recipients: aud.recipients.length },
    });
    const payload = { campaignId: campaign.id, test: input.audience === "me", ids: aud.recipients.map((r) => r.id), subject: input.subject, body: input.body, cta: input.cta };
    return { campaignId: campaign.id, jobId: (await enqueue(CAMPAIGN_JOB, payload, { tx }))! };
  });
  const result = (await runJobNow<Outcome>(jobId, campaignHandlers)) ?? { sent: 0, failed: 0 };
  console.log(`[campaign] "${input.subject}" to ${aud.label}: ${result.sent} sent, ${result.failed} failed of ${aud.recipients.length}`);
  return { campaignId, recipients: aud.recipients.length, ...result };
}

/** True if the same person already sent this subject to this audience a moment ago (double click / resubmit). */
export async function isRecentDuplicate(staffId: string, subject: string, audienceLabel: string, now = Date.now()): Promise<boolean> {
  const hit = await db.emailCampaign.findFirst({ where: { createdById: staffId, subject, audience: audienceLabel, createdAt: { gt: new Date(now - DUPLICATE_WINDOW_MS) } } });
  return Boolean(hit);
}

export const siteUrl = (path: string) => `${env.appUrl}${path}`;
