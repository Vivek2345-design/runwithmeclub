import Link from "next/link";
import { hueFor, initials } from "@/lib/format";
import { ShakeOnRender } from "./motion";
import { FEE_CONFLICT } from "@/lib/open-fee";

/** A tick that draws itself. */
export function Tick({ size = 18, className = "", circle = true }: { size?: number; className?: string; circle?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={`tick ${className}`} aria-hidden="true">
      {circle && <circle cx="12" cy="12" r="10" pathLength={1} />}
      <path d={circle ? "M7 12.5l3.5 3.5L17 9" : "M5 12.5l4.5 4.5L19 7.5"} pathLength={1} />
    </svg>
  );
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

/** Registration progress. `current` is the step being worked on; pass steps.length when all are done. */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="steps" aria-label="Registration progress">
      {steps.map((label, i) => (
        <li key={label} aria-current={i === current ? "step" : undefined} data-state={i < current ? "done" : i === current ? "now" : "next"}>
          <span className="step-dot" aria-hidden="true">{i < current ? <Tick size={14} circle={false} /> : i + 1}</span>
          <span>{label}<span className="sr-only">{i < current ? " (done)" : ""}</span></span>
        </li>
      ))}
    </ol>
  );
}

export function Badge({ children, tone = "" }: { children: React.ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const h = hueFor(name);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, hsl(${h} 60% 29%), hsl(${(h + 40) % 360} 60% 23%))` }}
    >
      {initials(name)}
    </span>
  );
}

export function PageHeader({ title, description, actions, back }: { title: string; description?: string; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-1 inline-flex min-h-6 items-center text-sm text-muted hover:text-ink">
            &larr; {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: React.ReactNode; tone?: "brand" | "teal" | "good" | "warn" }) {
  const toneCls = { brand: "bg-brand-soft text-brand", teal: "bg-teal-soft text-teal", good: "bg-good/15 text-good", warn: "bg-warn/15 text-warn" }[tone ?? "brand"];
  return (
    <div className="card">
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
        {icon && <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${toneCls}`}>{icon}</span>}
      </div>
      <div className="display mt-2 text-3xl font-extrabold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      {icon && <div className="mx-auto mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface-2 text-muted">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {text && <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** `as="h1"` where the heading is the page's own title; every page needs exactly one. */
export function SectionHeading({ eyebrow, title, text, center, as: Tag = "h2" }: { eyebrow?: string; title: string; text?: string; center?: boolean; as?: "h1" | "h2" }) {
  return (
    <div className={center ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
      <Tag className="text-3xl font-extrabold sm:text-4xl">{title}</Tag>
      {text && <p className="mt-3 text-base text-muted sm:text-lg">{text}</p>}
    </div>
  );
}

const MESSAGES: Record<string, string> = {
  saved: "Saved.",
  created: "Created.",
  deleted: "Deleted.",
  updated: "Updated.",
  notified: "Saved. All members are being notified by email and will see a popup.",
  paid: "Payment received. You're registered, see you there!",
  membership_paid: "Payment received. Your membership is active.",
  payment_required: "This is a paid event. Please pay to register.",
  payment_refund: "We received your payment but couldn't complete the booking. The club will contact you about a refund.",
  registered: "You're registered! We've emailed you the details.",
  pay_to_confirm: "One step left: complete the payment to register.",
  report_sent: "Today's registration report has been emailed.",
  report_nothing: "There is no published upcoming event to report on.",
  report_failed: "The report email could not be sent. Check the email settings (RESEND_API_KEY).",
  underage: "You are below the minimum age for this event.",
  no_dob: "Add your date of birth in your profile to register for this event.",
  addon_paid: "Payment received. Thank you!",
  entry_cancelled: "Your registration has been cancelled.",
  payment_pending: "Your payment is still being confirmed. We'll email you once it's done. Please don't pay again yet.",
  payment_failed: "The payment didn't go through. You can try again.",
  payment_checked: "Payment status refreshed.",
  email_sent: "Email is on its way. See Admin > Email for the delivery report.",
  no_recipients: "No one to send to: that audience has no members who accept emails.",
  duplicate_email: "You just sent that exact email to the same people. Wait a couple of minutes before sending it again.",
  email_limit: "You've sent a lot of emails in the last hour. Please wait a bit before sending more.",
  unsubscribed: "Done. You won't get event emails any more. You can switch them back on in Profile.",
  sent: "Message sent. We'll get back to you soon.",
  password_changed: "Password changed. Any other devices have been signed out.",
  going: "You're in! See you there.",
  waitlist: "The event is full, so you're on the waitlist. We'll let you know if a spot opens.",
  cancelled: "Registration cancelled.",
  admin_only: "Only admins can do that.",
  invalid: "Please check the form and try again.",
  fee_conflict: FEE_CONFLICT,
  too_many: "Too many attempts. Please wait a few minutes.",
  reg_closed: "Registration is closed. The event is on the website for visitors to see.",
  reg_opened: "Registration is open again.",
  wrong_password: "Your current password is incorrect.",
  not_found: "We couldn't find that.",
  full: "Sorry, that event is full.",
  closed: "Registration for this event is closed.",
  self: "You can't do that to your own account.",
  last_admin: "There must be at least one admin.",
  bad_file: "That file couldn't be read. Please upload a valid .gpx file under 5 MB.",
  connected: "Strava connected. Importing your activities now.",
  syncing: "Sync started. New activities will appear shortly.",
  not_configured: "Strava isn't set up on this site yet.",
  denied: "Strava access was not granted.",
  bad_state: "That sign-in link expired. Please try again.",
  missing_scope: "Please allow access to your activities on Strava.",
  already_linked: "That Strava account is linked to another member.",
  error: "Something went wrong. Please try again.",
  disconnected: "Strava disconnected.",
  strava_required: "Strava is required for club members, so it can't be disconnected. Contact the club if you need help.",
  strava_first: "Please connect Strava first. It's required to use the member area.",
  invalid_credentials: "That email and password don't match. Please try again.",
  email_taken: "An account with that email already exists. Try logging in instead.",
  weak_password: "Please use a password of at least 8 characters.",
  mismatch: "The two passwords don't match.",
  consent: "Please accept the Terms and Privacy Policy to join.",
  welcome: "Welcome to the club! Start by logging your first run or browsing events.",
  suspended: "This account has been suspended. Please contact the club.",
  reset_sent: "If an account exists for that email, we've sent a link to reset the password. It works for one hour.",
  password_reset: "Password updated. You can log in with your new password.",
  reset_invalid: "That reset link is invalid or has expired. Please request a new one.",
  published: "Published.",
  temp_password: "Temporary password set. Share it with the member securely; they should change it after signing in.",
  two_step_expired: "That took too long. Please log in again.",
  bad_code: "That code isn't right. Codes change every 30 seconds, so try the current one.",
  two_step_required: "Please switch on two-step sign-in before using the admin area.",
  recovery_used: "You used a recovery code. Each works once, so make new ones if you're running low.",
  two_step_off: "Two-step sign-in is switched off.",
  device_signed_out: "That device has been signed out.",
  devices_signed_out: "All other devices have been signed out.",
  guardian_asked: "We've emailed your parent or guardian. The link works for 7 days.",
  guardian_not_sent: "The email to your parent or guardian didn't go. Check the address and send it again.",
  guardian_invalid: "Enter their name and an email address that isn't your own.",
  guardian_needed: "This needs your parent or guardian's consent first.",
  export_denied: "Your password didn't match, or too many downloads were made. Try again later.",
  no_permission: "Your role doesn't allow that. Ask an admin if you need it.",
};

/** Good news that is not yet "done", so it gets no tick. */
const NO_TICK = new Set(["pay_to_confirm", "payment_pending", "report_nothing", "waitlist"]);

export function Flash({ ok, error }: { ok?: string; error?: string }) {
  const code = error ?? ok;
  if (!code) return null;
  const isError = Boolean(error);
  const message = (
    <p
      role={isError ? "alert" : "status"}
      className={`mb-5 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${isError ? "border-bad/40 bg-bad/10 text-bad" : "arrive border-good/40 bg-good/10 text-good"}`}
    >
      {!isError && !NO_TICK.has(code) && <Tick className="mt-px shrink-0" />}
      <span>{MESSAGES[code] ?? (isError ? "Something went wrong." : "Done.")}</span>
    </p>
  );
  return isError ? <ShakeOnRender>{message}</ShakeOnRender> : message;
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div data-field>
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}
