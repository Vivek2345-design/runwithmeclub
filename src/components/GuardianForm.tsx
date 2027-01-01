import { sendGuardianRequest } from "@/app/(member)/guardian-pending/actions";
import { SubmitButton } from "./client";
import { Field } from "./ui";

export function GuardianForm({ from, name, email }: { from: "/profile" | "/guardian-pending"; name: string | null; email: string | null }) {
  return (
    <form action={sendGuardianRequest.bind(null, from)} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Parent or guardian's name" htmlFor="guardianName"><input id="guardianName" name="guardianName" className="input" required minLength={2} maxLength={80} defaultValue={name ?? ""} /></Field>
        <Field label="Their email" htmlFor="guardianEmail"><input id="guardianEmail" name="guardianEmail" type="email" className="input" required maxLength={254} defaultValue={email ?? ""} /></Field>
      </div>
      <SubmitButton pendingText="Sending…">{email ? "Send the email again" : "Send the email"}</SubmitButton>
    </form>
  );
}
