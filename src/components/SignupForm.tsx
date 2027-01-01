"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { signup, type SignupState } from "@/app/(auth)/actions";
import { STATES, TSHIRT_SIZES, ageOn } from "@/lib/member-options";
import { revealErrors } from "./motion";
import { Field, Spinner, Steps } from "./ui";

function Err({ id, msg }: { id: string; msg?: string }) {
  return msg ? <p id={id} role="alert" className="mt-1 text-xs font-medium text-bad">{msg}</p> : null;
}

/** Flags two different passwords on the field itself, before anything is sent. */
function matchPasswords(ev: React.FormEvent<HTMLInputElement>) {
  const form = ev.currentTarget.form;
  const first = form?.elements.namedItem("password") as HTMLInputElement | null;
  const second = form?.elements.namedItem("confirm") as HTMLInputElement | null;
  if (first && second) second.setCustomValidity(second.value && first.value !== second.value ? "The two passwords don't match." : "");
}

export function SignupForm({ stravaRequired, maxDob, minDob, guardianConsent }: { stravaRequired: boolean; maxDob: string; minDob: string; guardianConsent: boolean }) {
  const [state, action, pending] = useActionState<SignupState, FormData>(signup, null);
  const e = state?.errors ?? {};
  const v = state?.values ?? {};
  // Uncontrolled inputs are reset after each submit, so re-fill from the returned values (never passwords).
  const key = state ? JSON.stringify(state.values) : "new";
  const [show, setShow] = useState(false);
  const [dob, setDob] = useState(v.dateOfBirth ?? "");
  // Under 18s join only once a parent or guardian agrees, so ask who that is.
  const minor = guardianConsent && /^\d{4}-\d{2}-\d{2}$/.test(dob) && ageOn(new Date(`${dob}T00:00:00.000Z`)) < 18;
  const form = useRef<HTMLFormElement>(null);
  /** Marks a field as wrong, for screen readers, the red border and the shake. */
  const bad = (k: string) => (e[k] ? { "aria-invalid": true, "aria-describedby": `err-${k}` } : {});

  useEffect(() => {
    if (state && Object.keys(state.errors).length) revealErrors(form.current);
  }, [state]);

  return (
    <form ref={form} action={action} className="smart-form space-y-6" key={key} noValidate={false}>
      <Steps steps={stravaRequired ? ["Details", "Strava", "Start running"] : ["Details", "Start running"]} current={0} />
      {e._form && <p role="alert" tabIndex={-1} data-form-error className="rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">{e._form}</p>}
      {Object.keys(e).length > 0 && !e._form && <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">Please fix the highlighted fields below.</p>}

      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-bold">Your account</legend>
        <Field label="Full name" htmlFor="name"><input id="name" name="name" className="input" required minLength={2} maxLength={80} autoComplete="name" defaultValue={v.name} {...bad("name")} /><Err id="err-name" msg={e.name} /></Field>
        <Field label="Email" htmlFor="email"><input id="email" name="email" type="email" className="input" required autoComplete="email" defaultValue={v.email} {...bad("email")} /><Err id="err-email" msg={e.email} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" htmlFor="password" hint="At least 8 characters.">
            <div className="relative">
              <input id="password" name="password" type={show ? "text" : "password"} className="input !pr-16" required minLength={8} maxLength={128} autoComplete="new-password" onInput={matchPasswords} {...bad("password")} />
              <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-label="Show passwords" className="absolute inset-y-0 right-0 rounded-r-[.7rem] px-3 text-xs font-semibold text-muted hover:text-ink">{show ? "Hide" : "Show"}</button>
            </div>
            <Err id="err-password" msg={e.password} />
          </Field>
          <Field label="Confirm password" htmlFor="confirm"><input id="confirm" name="confirm" type={show ? "text" : "password"} className="input" required minLength={8} autoComplete="new-password" onInput={matchPasswords} {...bad("confirm")} /><Err id="err-confirm" msg={e.confirm} /></Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-bold">About you</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date of birth" htmlFor="dateOfBirth"><input id="dateOfBirth" name="dateOfBirth" type="date" className="input" required min={minDob} max={maxDob} autoComplete="bday" defaultValue={v.dateOfBirth} onChange={(ev) => setDob(ev.currentTarget.value)} {...bad("dateOfBirth")} /><Err id="err-dateOfBirth" msg={e.dateOfBirth} /></Field>
          <Field label="Contact number" htmlFor="phone"><input id="phone" name="phone" type="tel" inputMode="tel" className="input" required autoComplete="tel" placeholder="+91 98765 43210" defaultValue={v.phone} {...bad("phone")} /><Err id="err-phone" msg={e.phone} /></Field>
        </div>
        <Field label="T-shirt size" htmlFor="tshirtSize" hint="Used for club and race T-shirts.">
          <select id="tshirtSize" name="tshirtSize" className="input" required defaultValue={v.tshirtSize ?? ""} {...bad("tshirtSize")}>
            <option value="" disabled>Choose a size</option>
            {TSHIRT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <Err id="err-tshirtSize" msg={e.tshirtSize} />
        </Field>
      </fieldset>

      {minor && (
        <fieldset className="space-y-4 rounded-xl border border-line p-4">
          <legend className="px-1 text-sm font-bold">Parent or guardian</legend>
          <p className="text-sm text-muted">Because you are under 18, we&rsquo;ll email them to ask for their consent. Your member area opens once they agree.</p>
          <Field label="Their name" htmlFor="guardianName"><input id="guardianName" name="guardianName" className="input" required minLength={2} maxLength={80} defaultValue={v.guardianName} {...bad("guardianName")} /><Err id="err-guardianName" msg={e.guardianName} /></Field>
          <Field label="Their email" htmlFor="guardianEmail"><input id="guardianEmail" name="guardianEmail" type="email" className="input" required maxLength={254} defaultValue={v.guardianEmail} {...bad("guardianEmail")} /><Err id="err-guardianEmail" msg={e.guardianEmail} /></Field>
        </fieldset>
      )}

      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-bold">Address</legend>
        <Field label="Complete address" htmlFor="address"><textarea id="address" name="address" className="input" required minLength={10} maxLength={300} rows={3} autoComplete="street-address" placeholder="House / flat, street, area" defaultValue={v.address} {...bad("address")} /><Err id="err-address" msg={e.address} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City" htmlFor="city"><input id="city" name="city" className="input" required maxLength={60} autoComplete="address-level2" defaultValue={v.city} {...bad("city")} /><Err id="err-city" msg={e.city} /></Field>
          <Field label="State" htmlFor="state">
            <select id="state" name="state" className="input" required autoComplete="address-level1" defaultValue={v.state ?? ""} {...bad("state")}>
              <option value="" disabled>Choose a state</option>
              {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <Err id="err-state" msg={e.state} />
          </Field>
        </div>
        <div className="sm:w-1/2 sm:pr-2"><Field label="Pincode" htmlFor="pincode"><input id="pincode" name="pincode" inputMode="numeric" className="input" required pattern="[1-9][0-9]{5}" maxLength={6} autoComplete="postal-code" placeholder="560001" defaultValue={v.pincode} {...bad("pincode")} /><Err id="err-pincode" msg={e.pincode} /></Field></div>
      </fieldset>

      {stravaRequired && (
        <div className="rounded-xl border border-[#fc4c02]/40 bg-[#fc4c02]/10 p-4 text-sm">
          <p className="font-bold">Strava is required</p>
          <p className="mt-1 text-muted">After you create your account we&rsquo;ll take you to Strava to connect it. Members need a Strava account (it&rsquo;s free) so runs, leaderboards and challenges are accurate. Access is read-only.</p>
        </div>
      )}

      <div data-field>
        <label className="flex items-start gap-2.5 text-sm text-muted">
          <input type="checkbox" name="consent" required className="mt-0.5 h-4 w-4 accent-[var(--brand)]" {...bad("consent")} />
          <span>I agree to the <Link href="/terms" className="underline" target="_blank">Terms</Link>, <Link href="/privacy" className="underline" target="_blank">Privacy Policy</Link> and <Link href="/conduct" className="underline" target="_blank">Code of Conduct</Link>, and I&rsquo;m {16} or older.</span>
        </label>
        <Err id="err-consent" msg={e.consent} />
      </div>

      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={pending} aria-busy={pending}>
        {pending ? <><Spinner />Creating account…</> : stravaRequired ? "Create account and connect Strava" : "Create account"}
      </button>
    </form>
  );
}
