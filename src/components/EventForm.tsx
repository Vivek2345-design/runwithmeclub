import type { Event } from "@prisma/client";
import { SubmitButton } from "./client";
import { Field } from "./ui";
import { EVENT_TYPES, fmtDate, toIstInput } from "@/lib/format";

const HUES: [number, string][] = [[18, "Sunrise"], [175, "Sea"], [140, "Forest"], [270, "Violet"], [340, "Rose"], [45, "Gold"], [215, "Ocean"]];

export function EventForm({ action, e, submit }: { action: (fd: FormData) => Promise<void>; e?: Event; submit: string }) {
  return (
    <form action={action} className="space-y-4">
      <Field label="Title" htmlFor="title"><input id="title" name="title" className="input" required minLength={3} maxLength={120} defaultValue={e?.title} placeholder="Saturday Long Run" /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Type" htmlFor="type"><select id="type" name="type" className="input" defaultValue={e?.type ?? "GROUP_RUN"}>{Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
        <Field label="Status" htmlFor="status"><select id="status" name="status" className="input" defaultValue={e?.status ?? "PUBLISHED"}><option value="PUBLISHED">Published (registration open)</option><option value="CLOSED">Registration closed</option><option value="CANCELLED">Cancelled</option>{e?.status === "DRAFT" && <option value="DRAFT">Draft (hidden)</option>}</select></Field>
        <Field label="Card colour" htmlFor="hue"><select id="hue" name="hue" className="input" defaultValue={e?.hue ?? 18}>{HUES.map(([h, n]) => <option key={h} value={h}>{n}</option>)}</select></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Starts (IST)" htmlFor="startsAt"><input id="startsAt" name="startsAt" type="datetime-local" className="input" required defaultValue={e ? toIstInput(e.startsAt) : ""} /></Field>
        <Field label="Ends (IST, optional)" htmlFor="endsAt"><input id="endsAt" name="endsAt" type="datetime-local" className="input" defaultValue={e?.endsAt ? toIstInput(e.endsAt) : ""} /></Field>
      </div>
      <Field label="Location" htmlFor="location"><input id="location" name="location" className="input" required maxLength={200} defaultValue={e?.location} placeholder="Meeting point and area" /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Distance (km)" htmlFor="distanceKm"><input id="distanceKm" name="distanceKm" type="number" step="0.1" min="0" className="input" defaultValue={e?.distanceKm ?? ""} /></Field>
        <Field label="Capacity" htmlFor="capacity" hint="Leave blank for unlimited."><input id="capacity" name="capacity" type="number" min="1" className="input" defaultValue={e?.capacity ?? ""} /></Field>
        <Field label="Fee (₹)" htmlFor="priceInr" hint="0 = free."><input id="priceInr" name="priceInr" type="number" min="0" className="input" defaultValue={e?.priceInr ?? 0} /></Field>
      </div>
      <Field label="Registration link (optional)" htmlFor="registrationUrl" hint="Where the Register now button should go, for example a Google Form or payment page. Leave blank to use the club&rsquo;s own registration.">
        <input id="registrationUrl" name="registrationUrl" type="text" inputMode="url" className="input" maxLength={500} placeholder="https://forms.gle/..." defaultValue={e?.registrationUrl ?? ""} />
      </Field>
      <fieldset className="space-y-3 rounded-xl border border-line p-4">
        <legend className="px-1 text-sm font-bold">Registration form</legend>
        <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" name="openForm" defaultChecked={e?.openForm} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" /><span><b>Open registration (no account needed)</b><br /><span className="text-muted">Collects name, email, mobile and gender on the event page, plus what you tick below. To charge a fee, enter it under Paid add-on and tick Payment is compulsory.</span></span></label>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          {([["askDob", "Ask date of birth", e?.askDob ?? false], ["askEmergency", "Ask emergency contact", e?.askEmergency ?? true], ["binaryGender", "Gender: Male / Female only", e?.binaryGender ?? false], ["addonRequired", "Payment is compulsory", e?.addonRequired ?? false]] as const).map(([n, l, on]) => (
            <label key={n} className="flex items-center gap-2"><input type="checkbox" name={n} defaultChecked={on} className="h-4 w-4 accent-[var(--brand)]" />{l}</label>
          ))}
        </div>
        <Field label="Banner image link (optional)" htmlFor="bannerUrl"><input id="bannerUrl" name="bannerUrl" className="input" maxLength={500} placeholder="https://..." defaultValue={e?.bannerUrl ?? ""} /></Field>
        <Field label="Minimum age (optional)" htmlFor="minAge" hint="Age on the day of the event. Leave empty for no limit."><input id="minAge" name="minAge" type="number" min={1} max={100} className="input" defaultValue={e?.minAge ?? ""} /></Field>
        <Field label="Distance / category (optional)" htmlFor="categoryLabel"><input id="categoryLabel" name="categoryLabel" className="input" maxLength={80} placeholder="8–10 km Run/Trek" defaultValue={e?.categoryLabel ?? ""} /></Field>
        <Field label="Registrations close (IST)" htmlFor="registrationClosesAt"><input id="registrationClosesAt" name="registrationClosesAt" type="datetime-local" className="input" defaultValue={e?.registrationClosesAt ? toIstInput(e.registrationClosesAt) : ""} /></Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Fee or paid add-on (optional)" htmlFor="addonLabel"><input id="addonLabel" name="addonLabel" className="input" maxLength={120} placeholder="Breakfast" defaultValue={e?.addonLabel ?? ""} /></Field>
          <Field label="Add-on price (₹)" htmlFor="addonPriceInr"><input id="addonPriceInr" name="addonPriceInr" type="number" min="0" className="input" defaultValue={e?.addonPriceInr ?? 0} /></Field>
        </div>
        <Field label="Add-on payment link (optional)" htmlFor="addonPaymentLink" hint="For example a Razorpay Payment Link. Used only while no payment gateway keys are set. Mark those payments as paid yourself."><input id="addonPaymentLink" name="addonPaymentLink" inputMode="url" className="input" maxLength={500} placeholder="https://rzp.io/..." defaultValue={e?.addonPaymentLink ?? ""} /></Field>
        <Field label="Razorpay Payment Button ID (optional)" htmlFor="addonButtonId" hint="The pl_... value from the button's code. Shown instead of the link while no gateway keys are set. Mark those payments as paid yourself."><input id="addonButtonId" name="addonButtonId" className="input" maxLength={40} pattern="pl_[A-Za-z0-9]{6,30}" placeholder="pl_XXXXXXXXXXXXXX" defaultValue={e?.addonButtonId ?? ""} /></Field>
        <Field label="Waiver participants must accept (optional)" htmlFor="waiver"><textarea id="waiver" name="waiver" className="input" rows={4} maxLength={3000} defaultValue={e?.waiver ?? ""} /></Field>
      </fieldset>
      <Field label="Google Maps link (optional)" htmlFor="mapUrl"><input id="mapUrl" name="mapUrl" inputMode="url" className="input" maxLength={500} defaultValue={e?.mapUrl ?? ""} /></Field>
      <Field label="Description" htmlFor="description"><textarea id="description" name="description" className="input" rows={6} required minLength={10} maxLength={5000} defaultValue={e?.description} placeholder="What to expect, pace, what to bring…" /></Field>
      {e?.notifiedAt ? (
        <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm text-muted">Members were notified about this event on {fmtDate(e.notifiedAt)}. Announcements are sent once per event.</p>
      ) : (
        <label className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-2/60 p-4 text-sm">
          <input type="checkbox" name="notify" defaultChecked={!e} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
          <span><b>Notify all members</b><br /><span className="text-muted">Emails every member who hasn&rsquo;t unsubscribed, and shows a &ldquo;new event&rdquo; popup the next time they visit. Sent once, and only when the event is Published and in the future.</span></span>
        </label>
      )}
      <SubmitButton>{submit}</SubmitButton>
    </form>
  );
}
