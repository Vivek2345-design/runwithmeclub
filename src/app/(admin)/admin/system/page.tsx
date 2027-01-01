import type { Metadata } from "next";
import { ConfirmButton, SubmitButton } from "@/components/client";
import { Badge, Flash, PageHeader, StatCard } from "@/components/ui";
import { db } from "@/lib/db";
import { openErrors } from "@/lib/errors";
import { FLAGS, flagState, type FlagKey } from "@/lib/flags";
import { fmtDateTime } from "@/lib/format";
import { requirePermission } from "@/lib/session";
import { METRICS, slowestPages, vitalsSummary, type Metric } from "@/lib/vitals";
import { discardFailedJob, markResolved, retryFailedJob, saveFlag } from "./actions";

export const metadata: Metadata = { title: "System" };
export const dynamic = "force-dynamic";

const STATES = { ON: "On", STAFF: "Staff only", OFF: "Off" } as const;

function rating(metric: Metric, value: number) {
  const { good, poor } = METRICS[metric];
  return value <= good ? { text: "Good", tone: "badge-good" } : value <= poor ? { text: "Needs work", tone: "badge-warn" } : { text: "Poor", tone: "badge-bad" };
}
const shown = (metric: Metric, value: number) => (METRICS[metric].unit ? `${Math.round(value).toLocaleString("en-IN")} ms` : value.toFixed(2));

export default async function SystemPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePermission("system");
  const sp = await searchParams;
  const keys = Object.keys(FLAGS) as FlagKey[];
  const [errors, dead, waiting, stuckMail, speed, slow, switches] = await Promise.all([
    openErrors(),
    db.job.findMany({ where: { status: "DEAD" }, orderBy: { finishedAt: "desc" }, take: 30 }),
    db.job.count({ where: { status: "PENDING" } }),
    db.emailOutbox.count({ where: { status: "DEAD" } }),
    vitalsSummary(),
    slowestPages(),
    Promise.all(keys.map(async (key) => ({ key, state: await flagState(key) }))),
  ]);

  return (
    <>
      <PageHeader title="System" description="Errors, background work, page speed and feature switches." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Open errors" value={errors.length} tone={errors.length ? "warn" : "good"} />
        <StatCard label="Failed jobs" value={dead.length} tone={dead.length ? "warn" : "good"} />
        <StatCard label="Jobs waiting" value={waiting} tone="teal" />
        <StatCard label="Emails given up" value={stuckMail} tone={stuckMail ? "warn" : "good"} />
      </div>

      <section className="card mt-6 !p-2 sm:!p-4">
        <h2 className="mb-2 px-2 font-bold sm:px-0">Errors</h2>
        {errors.length === 0 ? <p className="px-2 text-sm text-muted sm:px-0">Nothing unresolved.</p> : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead><tr><th>What</th><th>Where</th><th className="text-right">Times</th><th>Last seen</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{errors.map((e) => (
                <tr key={e.id}>
                  <td><div className="max-w-md break-words font-medium">{e.message}</div><div className="text-xs text-muted">{e.source === "server" ? "Server" : "Browser"}{e.digest ? `, reference ${e.digest}` : ""}</div></td>
                  <td className="break-all text-muted" data-label="Page">{e.route ?? "–"}</td>
                  <td className="tabular-nums sm:text-right" data-label="Times">{e.count}</td>
                  <td className="whitespace-nowrap text-muted" data-label="Last seen">{fmtDateTime(e.lastSeenAt)}</td>
                  <td className="sm:text-right"><form action={markResolved.bind(null, e.id)}><button className="btn btn-sm" aria-label={`Mark resolved: ${e.message}`}>Resolved</button></form></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      {dead.length > 0 && (
        <section className="card mt-6 !border-warn/50 !p-2 sm:!p-4">
          <h2 className="mb-2 px-2 font-bold sm:px-0">Background jobs that gave up</h2>
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead><tr><th>Job</th><th>Why</th><th>When</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{dead.map((j) => (
                <tr key={j.id}>
                  <td className="font-medium">{j.type}<div className="text-xs text-muted">{j.attempts} tries</div></td>
                  <td className="max-w-md break-words text-bad">{j.lastError}</td>
                  <td className="whitespace-nowrap text-muted" data-label="Gave up">{j.finishedAt ? fmtDateTime(j.finishedAt) : "–"}</td>
                  <td className="sm:text-right">
                    <div className="flex gap-2 sm:justify-end">
                      <form action={retryFailedJob.bind(null, j.id)}><SubmitButton className="btn btn-sm" pendingText="…">Try again</SubmitButton></form>
                      <form action={discardFailedJob.bind(null, j.id)}><ConfirmButton message="Discard this job? It will not run." className="btn btn-sm btn-ghost btn-danger">Discard</ConfirmButton></form>
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card mt-6 !p-2 sm:!p-4">
        <h2 className="mb-1 px-2 font-bold sm:px-0">Page speed on real visits</h2>
        <p className="mb-2 px-2 text-xs text-muted sm:px-0">Last 28 days. The figure three visits in four are at or under, which is how Google judges a page.</p>
        {speed.length === 0 ? <p className="px-2 text-sm text-muted sm:px-0">No visits measured yet.</p> : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead><tr><th>Measure</th><th>Device</th><th className="text-right">75th percentile</th><th>Rating</th><th className="text-right">Visits</th></tr></thead>
              <tbody>{speed.map((v) => {
                const r = rating(v.metric, v.p75);
                return (
                  <tr key={`${v.metric}-${v.device}`}>
                    <td className="font-medium">{METRICS[v.metric].label} <span className="text-xs text-muted">({v.metric})</span></td>
                    <td className="text-muted" data-label="Device">{v.device === "mobile" ? "Phone" : "Computer"}</td>
                    <td className="tabular-nums sm:text-right" data-label="75th percentile">{shown(v.metric, v.p75)}</td>
                    <td><Badge tone={r.tone}>{r.text}</Badge></td>
                    <td className="tabular-nums sm:text-right" data-label="Visits">{v.samples}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
        {slow.length > 0 && (
          <>
            <h3 className="mb-1 mt-4 px-2 text-sm font-bold sm:px-0">Slowest pages to show their main content</h3>
            <ul className="px-2 text-sm sm:px-0">{slow.map((p) => <li key={p.route} className="flex justify-between gap-3 border-t border-line py-1.5"><span className="break-all">{p.route}</span><span className="shrink-0 tabular-nums text-muted">{shown("LCP", p.p75)} · {p.samples} visits</span></li>)}</ul>
          </>
        )}
      </section>

      <section className="card mt-6">
        <h2 className="mb-3 font-bold">Feature switches</h2>
        <ul className="divide-y divide-line">{switches.map(({ key, state }) => (
          <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{FLAGS[key].label}</div><div className="text-xs text-muted">{FLAGS[key].help}</div></div>
            <form action={saveFlag.bind(null, key)} className="flex items-center gap-2">
              <select name="state" defaultValue={state} key={state} className="input !w-auto" aria-label={FLAGS[key].label}>{Object.entries(STATES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              <SubmitButton className="btn btn-sm" pendingText="…">Save</SubmitButton>
            </form>
          </li>
        ))}</ul>
      </section>
    </>
  );
}
