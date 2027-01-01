"use client";

import { useActionState } from "react";
import { cancelTwoStep, confirmTwoStep, newRecoveryCodes, startTwoStep, turnOffTwoStep, type CodesState } from "@/app/(member)/profile/two-step/actions";
import { ConfirmButton, CopyButton, SubmitButton } from "./client";
import { Badge, Field } from "./ui";

type Props = {
  enabled: boolean;
  codesLeft: number;
  canTurnOff: boolean;
  setup: { secret: string; uri: string; path: string; size: number } | null;
};

function Password({ id }: { id: string }) {
  return <Field label="Your password" htmlFor={id}><input id={id} name="password" type="password" className="input" required autoComplete="current-password" /></Field>;
}

function Problem({ text }: { text?: string }) {
  return text ? <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">{text}</p> : null;
}

/** One component for every stage, so the recovery codes stay on screen when the page behind them updates. */
export function TwoStepPanel({ enabled, codesLeft, canTurnOff, setup }: Props) {
  const [confirmed, confirm] = useActionState<CodesState, FormData>(confirmTwoStep, null);
  const [renewed, renew] = useActionState<CodesState, FormData>(newRecoveryCodes, null);
  const codes = renewed?.codes ?? confirmed?.codes;

  if (codes) {
    return (
      <section className="card max-w-xl space-y-4" aria-labelledby="codes-title">
        <h2 id="codes-title" className="font-bold">Save your recovery codes</h2>
        <p className="text-sm text-muted">If you lose your phone, one of these signs you in. Each works once. They are shown only now.</p>
        <ul className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2 p-4 font-mono text-sm">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <div className="flex flex-wrap gap-3">
          <CopyButton text={codes.join("\n")} label="Copy codes" />
          <a href="/profile/two-step" className="btn btn-primary btn-sm">I&rsquo;ve saved them</a>
        </div>
      </section>
    );
  }

  if (enabled) {
    return (
      <div className="max-w-xl space-y-6">
        <section className="card space-y-4">
          <div className="flex items-center justify-between gap-3"><h2 className="font-bold">Two-step sign-in</h2><Badge tone="badge-good">On</Badge></div>
          <p className="text-sm text-muted">Signing in needs your password and a code from your authenticator app. You have {codesLeft} unused recovery {codesLeft === 1 ? "code" : "codes"}.</p>
          <form action={renew} className="space-y-3">
            <Password id="renew-password" />
            <Problem text={renewed?.error} />
            <SubmitButton className="btn">Make new recovery codes</SubmitButton>
          </form>
        </section>
        {canTurnOff && (
          <section className="card space-y-3 !border-bad/40">
            <h2 className="font-bold">Switch it off</h2>
            <form action={turnOffTwoStep} className="space-y-3">
              <Password id="off-password" />
              <Field label="Code" htmlFor="off-code" hint="From your app, or a recovery code."><input id="off-code" name="code" className="input" required maxLength={20} autoComplete="one-time-code" /></Field>
              <ConfirmButton message="Switch off two-step sign-in? Your password alone will open your account." className="btn btn-danger">Switch off</ConfirmButton>
            </form>
          </section>
        )}
      </div>
    );
  }

  if (setup) {
    return (
      <section className="card max-w-xl space-y-5">
        <h2 className="font-bold">Set up your authenticator app</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Open Google Authenticator, Microsoft Authenticator, 1Password or similar.</li>
          <li>Add an account and scan this code. <a href={setup.uri} className="underline">On this phone? Open the app directly.</a></li>
          <li>Type the six digits the app shows.</li>
        </ol>
        <svg viewBox={`0 0 ${setup.size} ${setup.size}`} width="220" height="220" role="img" aria-label="QR code for your authenticator app" shapeRendering="crispEdges" className="rounded-lg">
          <rect width={setup.size} height={setup.size} fill="#fff" />
          <path d={setup.path} fill="#000" />
        </svg>
        <p className="text-sm text-muted">Can&rsquo;t scan? Enter this key instead: <code className="block select-all font-semibold text-ink">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code></p>
        <form action={confirm} className="space-y-3">
          <Field label="Six-digit code" htmlFor="code"><input id="code" name="code" className="input max-w-48" inputMode="numeric" required pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" /></Field>
          <Problem text={confirmed?.error} />
          <SubmitButton pendingText="Checking…">Switch on</SubmitButton>
        </form>
        <form action={cancelTwoStep}><button className="inline-flex min-h-6 items-center text-sm text-muted underline">Cancel</button></form>
      </section>
    );
  }

  return (
    <section className="card max-w-xl space-y-4">
      <div className="flex items-center justify-between gap-3"><h2 className="font-bold">Two-step sign-in</h2><Badge>Off</Badge></div>
      <p className="text-sm text-muted">Adds a six-digit code from an app on your phone to your password, so a stolen password alone can&rsquo;t open your account.</p>
      <form action={startTwoStep} className="space-y-3">
        <Password id="start-password" />
        <SubmitButton>Set up</SubmitButton>
      </form>
    </section>
  );
}
