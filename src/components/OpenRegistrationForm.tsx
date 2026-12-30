"use client";

import { PayButton } from "./PayButton";
import { useActionState } from "react";
import type { RegisterState } from "@/app/(site)/events/[slug]/register-actions";
import { Field } from "./ui";

function Err({ msg }: { msg?: string }) {
  return msg ? <p role="alert" className="mt-1 text-xs font-medium text-bad">{msg}</p> : null;
}

export function OpenRegistrationForm({
  action, genders, askDob, askEmergency, category, addonRequired, addonLabel, addonPrice, waiver, canPayOnline, defaults,
}: {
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
  defaults: { name?: string; email?: string; phone?: string };
}) {
  const [state, run, pending] = useActionState<RegisterState, FormData>(action, null);
  const e = state?.errors ?? {};
  const v: Record<string, string | undefined> = state?.values ?? defaults;

  return (
    <form action={run} key={state ? JSON.stringify(state) : "new"} className="space-y-4">
      {e._form && <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">{e._form}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="r-name"><input id="r-name" name="name" className="input" required maxLength={80} autoComplete="name" defaultValue={v.name} /><Err msg={e.name} /></Field>
        <Field label="Email" htmlFor="r-email"><input id="r-email" name="email" type="email" className="input" required autoComplete="email" defaultValue={v.email} /><Err msg={e.email} /></Field>
        <Field label="Mobile number" htmlFor="r-phone"><input id="r-phone" name="phone" type="tel" className="input" required autoComplete="tel" defaultValue={v.phone} /><Err msg={e.phone} /></Field>
        {askDob && <Field label="Date of birth" htmlFor="r-dob"><input id="r-dob" name="dateOfBirth" type="date" className="input" required autoComplete="bday" defaultValue={v.dateOfBirth} /><Err msg={e.dateOfBirth} /></Field>}
        <Field label="Gender" htmlFor="r-gender">
          <select id="r-gender" name="gender" className="input" required defaultValue={v.gender ?? ""}>
            <option value="" disabled>Choose</option>
            {genders.map((g) => <option key={g}>{g}</option>)}
          </select>
          <Err msg={e.gender} />
        </Field>
        {askEmergency && <><Field label="Emergency contact name" htmlFor="r-ename"><input id="r-ename" name="emergencyName" className="input" required maxLength={80} defaultValue={v.emergencyName} /><Err msg={e.emergencyName} /></Field>
        <Field label="Emergency contact number" htmlFor="r-ephone"><input id="r-ephone" name="emergencyPhone" type="tel" className="input" required defaultValue={v.emergencyPhone} /><Err msg={e.emergencyPhone} /></Field></>}
      </div>

      <fieldset className="space-y-2">
        <legend className="label">Your registration</legend>
        {category && <p className="rounded-xl border border-line p-3 text-sm"><b>Distance:</b> {category}</p>}
        {addonRequired && addonLabel ? (
          <p className="rounded-xl border border-line p-3 text-sm"><input type="hidden" name="addon" value="yes" /><b>{addonLabel}: ₹{addonPrice}</b><br /><span className="text-muted">{canPayOnline ? "UPI, cards and net banking. Your registration is complete once you've paid." : "Online payment isn't switched on yet. Please pay the organisers."}</span></p>
        ) : <p className="rounded-xl border border-line p-3 text-sm"><b>I am participating:</b> free</p>}
        {!addonRequired && addonLabel && (
          <label className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
            <input type="checkbox" name="addon" value="yes" defaultChecked={v.addon === "yes"} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
            <span><b>I want to opt for {addonLabel}: ₹{addonPrice}</b><br /><span className="text-muted">{canPayOnline ? "You'll pay online on the next page." : "Online payment isn't switched on yet. Please pay the organisers."}</span></span>
          </label>
        )}
      </fieldset>

      {waiver && (
        <div>
          <div className="mb-2 rounded-xl bg-surface-2 p-3 text-xs leading-5 text-muted"><b className="text-ink">Waiver statement:</b> {waiver}</div>
          <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" name="waiver" required defaultChecked={v.waiver === "on"} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" /><span>I have read and I agree to the waiver statement.</span></label>
          <Err msg={e.waiver} />
        </div>
      )}
      <div className="hidden" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {state?.pay ? (
        <div className="space-y-2">
          <PayButton purchase={{ kind: "ADDON", token: state.pay }} label={`Pay ₹${addonPrice} and register`} className="btn btn-primary btn-lg w-full" autoStart />
          <button type="submit" className="btn w-full" disabled={pending} aria-busy={pending}>{pending ? "Saving…" : "I changed my details"}</button>
        </div>
      ) : (
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={pending} aria-busy={pending}>{pending ? "Please wait…" : addonRequired && canPayOnline ? `Pay ₹${addonPrice} and register` : "Register"}</button>
      )}
      <p className="text-xs text-muted">We use these details to run this event and contact you{askEmergency ? " or your emergency contact" : ""}. See our <a href="/privacy" className="underline" target="_blank">privacy policy</a>.</p>
    </form>
  );
}
