import type { Metadata } from "next";
import Link from "next/link";
import { GuardianForm } from "@/components/GuardianForm";
import { SubmitButton, ConfirmButton } from "@/components/client";
import { Avatar, Badge, Field, Flash, PageHeader } from "@/components/ui";
import { PLANS, type PlanKey } from "@/lib/brand";
import { CONSENT_LABELS, consentHistory, type ConsentKind } from "@/lib/consent";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { fmtDate, fmtTime, inr } from "@/lib/format";
import { guardianMissing, guardianPending } from "@/lib/guardian";
import { STATES, TSHIRT_SIZES, ageOn } from "@/lib/member-fields";
import { needsStravaConnection } from "@/lib/strava-gate";
import { roleLabel } from "@/lib/permissions";
import { deviceName, requireUser } from "@/lib/session";
import { changePassword, deleteAccount, disconnectStrava, signOutDevice, signOutOtherDevices, updatePrivacy, updateProfile, updateTraining } from "./actions";

export const metadata: Metadata = { title: "Profile" };
export const dynamic = "force-dynamic";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; strava?: string }> }) {
  const user = await requireUser("/profile");
  const sp = await searchParams;
  const plan = PLANS[(user.plan as PlanKey) in PLANS ? (user.plan as PlanKey) : "FREE"];
  const stravaMsg = sp.strava;
  const payments = await db.payment.findMany({ where: { userId: user.id, status: { in: ["PAID", "REFUNDED"] } }, orderBy: { createdAt: "desc" }, take: 20 });
  const stravaRequired = needsStravaConnection({ role: user.role, stravaId: null }, env.requireStrava);
  const [devices, consents] = await Promise.all([
    db.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" }, take: 20 }),
    consentHistory(user.id),
  ]);
  const needsConsent = guardianPending(user) || guardianMissing(user);

  return (
    <>
      <PageHeader title="Profile & settings" />
      <Flash ok={sp.ok ?? (["connected", "syncing", "disconnected"].includes(stravaMsg ?? "") ? stravaMsg : undefined)} error={sp.error ?? (stravaMsg && !["connected", "syncing", "disconnected"].includes(stravaMsg) ? stravaMsg : undefined)} />

      <div className="card mb-6 flex flex-wrap items-center gap-4">
        <Avatar name={user.name} size={64} />
        <div className="min-w-0 flex-1">
          <div className="text-xl font-extrabold">{user.name}</div>
          <div className="text-sm text-muted">{user.email} &middot; joined {fmtDate(user.createdAt)}</div>
          <div className="mt-2 flex flex-wrap gap-2"><Badge tone="badge-brand">{plan.name} plan</Badge>{user.group && <Badge tone="badge-teal">{user.group.name}</Badge>}{user.role !== "MEMBER" && <Badge>{roleLabel(user.role)}</Badge>}{user.membershipUntil && <Badge>Valid until {fmtDate(user.membershipUntil)}</Badge>}</div>
        </div>
      </div>

      {needsConsent && (
        <section className="card mb-6 space-y-3 !border-brand/40" aria-labelledby="consent-title">
          <h2 id="consent-title" className="font-bold">Parent or guardian consent</h2>
          <p className="text-sm text-muted">You are under 18, so we need a parent or guardian to agree to your membership.{user.guardianEmail ? ` We last asked ${user.guardianEmail}.` : ""}</p>
          <GuardianForm from="/profile" name={user.guardianName} email={user.guardianEmail} />
        </section>
      )}

      {payments.length > 0 && (
        <section className="card mb-6">
          <h2 className="mb-3 font-bold">Payments</h2>
          <ul className="divide-y divide-line text-sm">{payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{p.description} <span className="text-muted">&middot; {fmtDate(p.paidAt ?? p.createdAt)} &middot; {p.gatewayPaymentId}</span></span><span className="font-semibold">{inr(p.amountPaise / 100)}{p.status === "REFUNDED" && <span className="badge badge-warn ml-2">Refunded</span>}</span></li>
          ))}</ul>
        </section>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-4 font-bold">Personal details</h2>
          <form action={updateProfile} className="space-y-4">
            <Field label="Full name" htmlFor="name"><input id="name" name="name" className="input" required minLength={2} maxLength={80} defaultValue={user.name} /></Field>
            {user.dateOfBirth && <p className="text-sm text-muted">Date of birth: <span className="font-medium text-ink">{fmtDate(user.dateOfBirth)}</span> ({ageOn(user.dateOfBirth)} years). To correct it, contact the club.</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Contact number" htmlFor="phone"><input id="phone" name="phone" type="tel" className="input" maxLength={20} defaultValue={user.phone ?? ""} autoComplete="tel" /></Field>
              <Field label="T-shirt size" htmlFor="tshirtSize"><select id="tshirtSize" name="tshirtSize" className="input" defaultValue={user.tshirtSize ?? ""}><option value="">Not set</option>{TSHIRT_SIZES.map((t) => <option key={t}>{t}</option>)}</select></Field>
            </div>
            <Field label="Complete address" htmlFor="address"><textarea id="address" name="address" className="input" rows={3} maxLength={300} defaultValue={user.address ?? ""} autoComplete="street-address" /></Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="City" htmlFor="city"><input id="city" name="city" className="input" maxLength={60} defaultValue={user.city ?? ""} /></Field>
              <Field label="State" htmlFor="state"><select id="state" name="state" className="input" defaultValue={user.state ?? ""}><option value="">Not set</option>{STATES.map((st) => <option key={st}>{st}</option>)}</select></Field>
              <Field label="Pincode" htmlFor="pincode"><input id="pincode" name="pincode" inputMode="numeric" className="input" maxLength={6} defaultValue={user.pincode ?? ""} /></Field>
            </div>
            <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" name="emailEvents" defaultChecked={user.emailEvents} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" /><span><b>Email me club news and event updates</b><br /><span className="text-muted">New events, announcements and messages from your coaches or pace group. Account emails such as password resets are always sent.</span></span></label>
            <Field label="Emergency contact" htmlFor="emergencyContact" hint="Name and phone. Only club coaches can see this."><input id="emergencyContact" name="emergencyContact" className="input" maxLength={120} defaultValue={user.emergencyContact ?? ""} /></Field>
            <Field label="About you" htmlFor="bio"><textarea id="bio" name="bio" className="input" maxLength={500} defaultValue={user.bio ?? ""} placeholder="Your running goals, favourite distance…" /></Field>
            <SubmitButton>Save details</SubmitButton>
          </form>
        </section>

        <div className="space-y-6">
          <section className="card">
            <h2 className="font-bold">Training settings</h2>
            <p className="mb-4 mt-1 text-sm text-muted">Used to score each workout. With an FTP, rides and runs with power use power; otherwise heart rate; otherwise sport defaults (max HR 190, resting 55).</p>
            <form action={updateTraining} className="grid gap-4 sm:grid-cols-3">
              <Field label="Max HR" htmlFor="maxHr"><input id="maxHr" name="maxHr" type="number" className="input" defaultValue={user.maxHr ?? ""} /></Field>
              <Field label="Resting HR" htmlFor="restHr"><input id="restHr" name="restHr" type="number" className="input" defaultValue={user.restHr ?? ""} /></Field>
              <Field label="FTP (watts)" htmlFor="ftp"><input id="ftp" name="ftp" type="number" className="input" defaultValue={user.ftp ?? ""} /></Field>
              <div className="sm:col-span-3"><SubmitButton>Save and recalculate</SubmitButton></div>
            </form>
          </section>

          <section className="card">
            <div className="flex items-center justify-between"><h2 className="font-bold">Strava</h2>{user.stravaId ? <Badge tone="badge-good">Connected</Badge> : <Badge tone={stravaRequired ? "badge-warn" : ""}>{stravaRequired ? "Required" : "Optional"}</Badge>}</div>
            {user.stravaId ? (
              <>
                <p className="mt-2 text-sm text-muted">Your Strava activities are imported automatically. {user.lastSyncAt ? `Last synced ${fmtDate(user.lastSyncAt)}.` : "Waiting for the first sync."}{user.syncStatus === "RATE_LIMITED" && " Strava's rate limit was hit; the next sync will continue."}{user.syncStatus === "ERROR" && " The last sync failed; try again shortly."}</p>
                <div className="mt-4 flex gap-2">
                  <form action="/api/strava/sync" method="post"><SubmitButton className="btn btn-sm" pendingText="Syncing…">Sync now</SubmitButton></form>
                  {stravaRequired ? <p className="self-center text-xs text-muted">Strava is required for club members.</p> : <form action={disconnectStrava}><ConfirmButton message="Disconnect Strava? Activities already imported stay in your log.">Disconnect</ConfirmButton></form>}
                </div>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm text-muted">Link Strava to import your runs automatically. {stravaRequired ? "It is required for club members." : "You can use the club fully without it."}</p>
                {env.stravaConfigured ? <a className="btn btn-primary btn-sm mt-4" href="/api/strava/connect">Connect Strava</a> : <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">Strava isn&rsquo;t set up on this site yet. Log runs manually or upload GPX files in the meantime.</p>}
              </>
            )}
          </section>

          <section className="card">
            <h2 className="mb-4 font-bold">Change password</h2>
            <form action={changePassword} className="space-y-3">
              <Field label="Current password" htmlFor="current"><input id="current" name="current" type="password" className="input" required autoComplete="current-password" /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="New password" htmlFor="next"><input id="next" name="next" type="password" className="input" required minLength={8} autoComplete="new-password" /></Field>
                <Field label="Confirm" htmlFor="confirm"><input id="confirm" name="confirm" type="password" className="input" required minLength={8} autoComplete="new-password" /></Field>
              </div>
              <SubmitButton>Update password</SubmitButton>
            </form>
          </section>

          <section className="card">
            <div className="flex items-center justify-between gap-3"><h2 className="font-bold">Two-step sign-in</h2><Badge tone={user.totpEnabledAt ? "badge-good" : ""}>{user.totpEnabledAt ? "On" : "Off"}</Badge></div>
            <p className="mb-3 mt-2 text-sm text-muted">A code from your phone as well as your password.{user.role !== "MEMBER" && !user.totpEnabledAt ? " Strongly advised for staff accounts." : ""}</p>
            <Link href="/profile/two-step" className="btn btn-sm">{user.totpEnabledAt ? "Manage" : "Set up"}</Link>
          </section>

          <section className="card">
            <h2 className="font-bold">Signed-in devices</h2>
            <ul className="mt-2 divide-y divide-line text-sm">
              {devices.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                  <span>{deviceName(s.userAgent)}<span className="block text-xs text-muted">Last used {fmtDate(s.lastSeenAt)}, {fmtTime(s.lastSeenAt)}</span></span>
                  {s.id === user.sessionId ? <Badge tone="badge-good">This device</Badge> : <form action={signOutDevice.bind(null, s.id)}><button className="btn btn-sm" aria-label={`Sign out ${deviceName(s.userAgent)}, last used ${fmtDate(s.lastSeenAt)}`}>Sign out</button></form>}
                </li>
              ))}
              {devices.length === 0 && <li className="py-2 text-muted">Devices appear here after your next login.</li>}
            </ul>
            <form action={signOutOtherDevices} className="mt-3"><ConfirmButton message="Sign out every other device?" className="btn btn-sm">Sign out all other devices</ConfirmButton></form>
          </section>

          <section className="card">
            <h2 className="font-bold">Privacy</h2>
            <form action={updatePrivacy} className="mt-3 space-y-3">
              <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" name="showOnBoards" defaultChecked={user.showOnBoards} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" /><span><b>Show my name on public lists</b><br /><span className="text-muted">Leaderboards, challenge standings and event attendee lists. Switched off, you appear as &ldquo;Private runner&rdquo;; club staff still see your name.</span></span></label>
              <SubmitButton>Save</SubmitButton>
            </form>
          </section>

          <section className="card">
            <h2 className="font-bold">Your data</h2>
            <p className="mb-3 mt-1 text-sm text-muted">Download your profile, activities, registrations, payments, goals and consents as a file.</p>
            <form action="/profile/export" method="post" className="flex flex-wrap items-end gap-3">
              <div className="min-w-48 flex-1"><Field label="Confirm with your password" htmlFor="xpw"><input id="xpw" name="password" type="password" className="input" required autoComplete="current-password" /></Field></div>
              <button className="btn">Download my data</button>
            </form>
            {consents.length > 0 && (
              <>
                <h3 className="mt-5 text-sm font-bold">What you have agreed to</h3>
                <ul className="mt-2 space-y-1 text-sm text-muted">
                  {consents.map((c) => <li key={c.id}>{fmtDate(c.createdAt)}: {CONSENT_LABELS[c.kind as ConsentKind] ?? c.kind}, <span className="font-medium text-ink">{c.granted ? "agreed" : "withdrawn"}</span></li>)}
                </ul>
              </>
            )}
          </section>

          <section className="card !border-bad/40">
            <h2 className="font-bold">Delete account</h2>
            <p className="mb-3 mt-1 text-sm text-muted">Permanently removes your profile, activities, registrations and goals. This can&rsquo;t be undone.</p>
            <form action={deleteAccount} className="flex flex-wrap items-end gap-3">
              <div className="min-w-48 flex-1"><Field label="Confirm with your password" htmlFor="dpw"><input id="dpw" name="password" type="password" className="input" required autoComplete="current-password" /></Field></div>
              <ConfirmButton message="Permanently delete your account and all your data?" className="btn btn-danger">Delete my account</ConfirmButton>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
