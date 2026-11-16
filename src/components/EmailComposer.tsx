"use client";

import { useState } from "react";
import { SubmitButton } from "./client";
import type { AudienceOption } from "@/lib/campaign";

/** Compose-and-send form shared by announcements, events, groups and the Email page. Asks for confirmation with the real recipient count. */
export function EmailComposer({
  action, options, kind, refId, returnTo, defaults,
}: {
  action: (fd: FormData) => Promise<void>;
  options: AudienceOption[];
  kind: "ANNOUNCEMENT" | "EVENT" | "GROUP" | "CUSTOM";
  refId?: string;
  returnTo: string;
  defaults: { audience?: string; subject?: string; message?: string };
}) {
  const [audience, setAudience] = useState(defaults.audience && options.some((o) => o.value === defaults.audience) ? defaults.audience : (options.find((o) => o.value === "all")?.value ?? options[0].value));
  const chosen = options.find((o) => o.value === audience) ?? options[0];
  const test = audience === "me";

  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(e) => {
        const msg = test ? "Send a test email to yourself?" : `Send this email to ${chosen.count} ${chosen.count === 1 ? "person" : "people"}? It can't be undone.`;
        if (!confirm(msg)) e.preventDefault();
      }}
    >
      <input type="hidden" name="kind" value={kind} />
      {refId && <input type="hidden" name="refId" value={refId} />}
      <input type="hidden" name="returnTo" value={returnTo} />
      <div>
        <label className="label" htmlFor={`aud-${kind}-${refId ?? "x"}`}>Send to</label>
        <select id={`aud-${kind}-${refId ?? "x"}`} name="audience" className="input" value={audience} onChange={(e) => setAudience(e.target.value)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
        </select>
        <p className="hint">
          {chosen.count === 0 ? "Nobody in this group accepts club emails, so nothing would be sent." : test ? "Only you will get this, so you can check how it looks." : `Reaches ${chosen.count} ${chosen.count === 1 ? "person" : "people"}. Members who unsubscribed are left out.`}
          {chosen.count > 90 && !test && " Heads up: Resend's free plan allows about 100 emails a day."}
        </p>
      </div>
      <div>
        <label className="label" htmlFor={`sub-${kind}-${refId ?? "x"}`}>Subject</label>
        <input id={`sub-${kind}-${refId ?? "x"}`} name="subject" className="input" required minLength={3} maxLength={150} defaultValue={defaults.subject} />
      </div>
      <div>
        <label className="label" htmlFor={`msg-${kind}-${refId ?? "x"}`}>Message</label>
        <textarea id={`msg-${kind}-${refId ?? "x"}`} name="message" className="input" rows={7} required minLength={5} maxLength={5000} defaultValue={defaults.message} />
        <p className="hint">Each person gets it with their first name at the top and an unsubscribe link at the bottom.</p>
      </div>
      <SubmitButton className="btn btn-primary" pendingText="Sending…">{test ? "Send test to me" : "Send email"}</SubmitButton>
    </form>
  );
}
