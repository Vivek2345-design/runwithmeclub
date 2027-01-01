"use client";

import { loadCheckout, PayButton } from "./PayButton";
import { useActionState, useEffect, useRef, useState } from "react";
import type { RegisterState } from "@/app/(site)/events/[slug]/register-actions";
import { revealErrors } from "./motion";
import { ageOn } from "@/lib/member-options";
import { Field, Spinner, Steps } from "./ui";

function Err({ id, msg }: { id: string; msg?: string }) {
  return msg ? <p id={id} role="alert" className="mt-1 text-xs font-medium text-bad">{msg}</p> : null;
}

export function OpenRegistrationForm({
  action, genders, askDob, askEmergency, category, addonRequired, addonLabel, addonPrice, waiver, canPayOnline, preloadCheckout, defaults, guardianConsent,
}: {
  guardianConsent: boolean;
  action: (prev: RegisterState, fd: FormData) => Promise<RegisterState>;
  genders: readonly string[];
  askDob: boolean;
  askEmergency: boolean;
  category: string | null;
  addonRequired: boolean;
  addonLabel: string | null;
  addonPrice: number;
  waiver: string | null;
  canPayOnline: boolean;
  /** Fetch Razorpay's script as soon as someone starts filling in, so the payment window opens without a wait. */
  preloadCheckout: boolean;
  defaults: { name?: string; email?: string; phone?: string };
}) {
  const [state, run, pending] = useActionState<RegisterState, FormData>(action, null);
  const [taken, setTaken] = useState(false);
  const [paid, setPaid] = useState(false);
  const [dob, setDob] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const e = state?.errors ?? {};
  const v: Record<string, string | undefined> = state?.values ?? defaults;
  const born = dob || v.dateOfBirth || "";
  const minor = guardianConsent && /^\d{4}-\d{2}-\d{2}$/.test(born) && ageOn(new Date(`${born}T00:00:00.000Z`)) < 18;
  const steps = addonRequired ? ["Details", "Payment", "Confirmed"] : ["Details", "Confirmed"];
  /** Marks a field as wrong, for screen readers, the red border and the shake. */
  const bad = (k: string) => (e[k] ? { "aria-invalid": true, "aria-describedby": `err-r-${k}` } : {});

  useEffect(() => {
    if (state && Object.keys(state.errors).length) revealErrors(form.current);
  }, [state]);

  return (
    <form ref={form} action={run} key={state ? JSON.stringify(state) : "new"} className="smart-form space-y-4" onFocus={preloadCheckout ? () => void loadCheckout() : undefined}>
      <Steps steps={steps} current={paid ? steps.length : state?.pay ? 1 : 0} />
      {e._form && <p role="alert" tabIndex={-1} data-form-error className="rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">{e._form}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="r-name"><input id="r-name" name="name" className="input" required maxLength={80} autoComplete="name" defaultValue={v.name} {...bad("name")} /><Err id="err-r-name" msg={e.name} /></Field>
        <Field label="Email" htmlFor="r-email"><input id="r-email" name="email" type="email" className="input" required autoComplete="email" defaultValue={v.email} {...bad("email")} /><Err id="err-r-email" msg={e.email} /></Field>
        <Field label="Mobile number" htmlFor="r-phone"><input id="r-phone" name="phone" type="tel" className="input" required autoComplete="tel" defaultValue={v.phone} {...bad("phone")} /><Err id="err-r-phone" msg={e.phone} /></Field>
        {askDob && <Field label="Date of birth" htmlFor="r-dob"><input id="r-dob" name="dateOfBirth" type="date" className="input" required autoComplete="bday" defaultValue={v.dateOfBirth} onChange={(ev) => setDob(ev.currentTarget.value)} {...bad("dateOfBirth")} /><Err id="err-r-dateOfBirth" msg={e.dateOfBirth} /></Field>}
        <Field label="Gender" htmlFor="r-gender">
          <select id="r-gender" name="gender" className="input" required defaultValue={v.gender ?? ""} {...bad("gender")}>
            <option value="" disabled>Choose</option>
            {genders.map((g) => <option key={g}>{g}</option>)}
          </select>
          <Err id="err-r-gender" msg={e.gender} />
        </Field>
        {askEmergency && <><Field label="Emergency contact name" htmlFor="r-ename"><input id="r-ename" name="emergencyName" className="input" required maxLength={80} defaultValue={v.emergencyName} {...bad("emergencyName")} /><Err id="err-r-emergencyName" msg={e.emergencyName} /></Field>
        <Field label="Emergency contact number" htmlFor="r-ephone"><input id="r-ephone" name="emergencyPhone" type="tel" className="input" required defaultValue={v.emergencyPhone} {...bad("emergencyPhone")} /><Err id="err-r-emergencyPhone" msg={e.emergencyPhone} /></Field></>}
      </div>

      <fieldset className="space-y-2">
        <legend className="label">Your registration</legend>
        {category && <p className="rounded-xl border border-line p-3 text-sm"><b>Distance:</b> {category}</p>}
        {addonRequired && addonLabel ? (
          <p className="rounded-xl border border-line p-3 text-sm"><input type="hidden" name="addon" value="yes" /><b>{addonLabel}: ₹{addonPrice}</b><br /><span className="text-muted">{canPayOnline ? "UPI, cards and net banking. Your registration is complete once you've paid." : "Online payment isn't available right now. Please contact the organisers."}</span></p>
        ) : <p className="rounded-xl border border-line p-3 text-sm"><b>I am participating:</b> free</p>}
        {!addonRequired && addonLabel && (
          <label className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm transition-colors has-checked:border-brand has-checked:bg-brand-soft">
            <input type="checkbox" name="addon" value="yes" defaultChecked={v.addon === "yes"} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
            <span><b>I want to opt for {addonLabel}: ₹{addonPrice}</b><br /><span className="text-muted">{canPayOnline ? "You'll pay online on the next page." : "Online payment isn't available right now. Please contact the organisers."}</span></span>
          </label>
        )}
      </fieldset>

      {waiver && (
        <div data-field>
          <div className="mb-2 rounded-xl bg-surface-2 p-3 text-xs leading-5 text-muted"><b className="text-ink">Waiver statement:</b> {waiver}</div>
          <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" name="waiver" required defaultChecked={v.waiver === "on"} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" {...bad("waiver")} /><span>I have read and I agree to the waiver statement.</span></label>
          <Err id="err-r-waiver" msg={e.waiver} />
        </div>
      )}
      {minor && (
        <div data-field>
          <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" name="guardian" required defaultChecked={v.guardian === "on"} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" {...bad("guardian")} /><span>This participant is under 18. I am their parent or guardian, or I have their agreement to this registration{waiver ? " and the waiver" : ""}.</span></label>
          <Err id="err-r-guardian" msg={e.guardian} />
        </div>
      )}
      <div className="hidden" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {state?.pay ? (
        <div className="space-y-2">
          <PayButton purchase={{ kind: "ADDON", token: state.pay }} label={`Pay ₹${addonPrice} and register`} className="btn btn-primary btn-lg w-full" autoStart onTaken={() => setTaken(true)} onPaid={() => setPaid(true)} />
          {!taken && <button type="submit" className="btn w-full" disabled={pending} aria-busy={pending}>{pending ? <><Spinner />Saving…</> : "I changed my details"}</button>}
        </div>
      ) : (
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={pending} aria-busy={pending}>{pending ? <><Spinner />Registering…</> : addonRequired && canPayOnline ? `Pay ₹${addonPrice} and register` : "Register"}</button>
      )}
      <p className="text-xs text-muted">We use these details to run this event and contact you{askEmergency ? " or your emergency contact" : ""}. See our <a href="/privacy" className="underline" target="_blank">privacy policy</a>.</p>
    </form>
  );
}
