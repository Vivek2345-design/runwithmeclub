// Switches for releasing and turning off features without a new deploy. Set under Admin > System.
import { db } from "./db";
import { isStaffRole } from "./permissions";

export type FlagState = "OFF" | "STAFF" | "ON";

export const FLAGS = {
  guardian_consent: { label: "Parental consent for 16 and 17 year olds", help: "New members under 18 wait for a parent or guardian to agree before they can use the member area.", initial: "ON" },
  web_vitals: { label: "Measure page speed on real visits", help: "Anonymous timings from visitors' browsers, shown on this page.", initial: "ON" },
  browser_errors: { label: "Collect errors from visitors' browsers", help: "So a broken page is noticed without anyone having to report it.", initial: "ON" },
  error_alerts: { label: "Email admins about new errors", help: "At most one email an hour, and only for an error not seen before.", initial: "ON" },
} as const satisfies Record<string, { label: string; help: string; initial: FlagState }>;

export type FlagKey = keyof typeof FLAGS;

const TTL_MS = 30_000;
let kept: { at: number; rows: Promise<Map<string, string>> } | null = null;

function states() {
  if (!kept || Date.now() - kept.at >= TTL_MS) {
    const rows = db.featureFlag.findMany().then((all) => new Map(all.map((f) => [f.key, f.state])));
    kept = { at: Date.now(), rows };
    rows.catch(() => { if (kept?.rows === rows) kept = null; });
  }
  return kept.rows;
}

/** Forget the cached switches, after one is changed. */
export const forgetFlags = () => { kept = null; };

export async function flagState(key: FlagKey): Promise<FlagState> {
  // If the switches cannot be read, each one falls back to how it was shipped.
  const saved = await states().then((m) => m.get(key), () => undefined);
  return saved === "OFF" || saved === "STAFF" || saved === "ON" ? saved : FLAGS[key].initial;
}

/** STAFF means only people with an admin-area role see it, for a trial run before everyone does. */
export async function isEnabled(key: FlagKey, user?: { role: string } | null): Promise<boolean> {
  const state = await flagState(key);
  return state === "ON" || (state === "STAFF" && Boolean(user && isStaffRole(user.role)));
}

export async function setFlag(key: FlagKey, state: FlagState) {
  await db.featureFlag.upsert({ where: { key }, create: { key, state }, update: { state } });
  forgetFlags();
}
