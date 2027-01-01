import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { cache } from "react";
import { db } from "./db";
import { env } from "./env";
import { can, isStaffRole, type Permission } from "./permissions";

const COOKIE = "session";
const MAX_AGE = 60 * 60 * 24 * 30;
// Between the password and the six-digit code of two-step sign-in.
const STEP_COOKIE = "two_step";
const STEP_MAX_AGE = 5 * 60;
const TOUCH_MS = 60 * 60 * 1000;

function secret() {
  return new TextEncoder().encode(env.sessionSecret);
}

const cookieOptions = (maxAge: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge });

const sign = (payload: Record<string, unknown>, maxAge: number) =>
  new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${maxAge}s`).sign(secret());

/** The signed contents of one of our cookies, or null if it is missing, altered or expired. */
async function read(name: string) {
  const token = (await cookies()).get(name)?.value;
  if (!token) return null;
  try {
    return (await jwtVerify(token, secret())).payload;
  } catch {
    return null;
  }
}

/** A short, readable "Chrome on Android" from a browser's user-agent, for the list of signed-in devices. */
export function deviceName(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  const system = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return browser && system ? `${browser} on ${system}` : browser || system || "Unknown device";
}

export async function createSession(userId: string) {
  const { sessionEpoch } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { sessionEpoch: true } });
  const userAgent = (await headers()).get("user-agent")?.slice(0, 250) ?? null;
  const { id } = await db.session.create({ data: { userId, userAgent, expiresAt: new Date(Date.now() + MAX_AGE * 1000) }, select: { id: true } });
  (await cookies()).set(COOKIE, await sign({ uid: userId, v: sessionEpoch, sid: id }, MAX_AGE), cookieOptions(MAX_AGE));
}

/** Signs this device out. The session is removed, so a copy of the cookie stops working too. */
export async function destroySession() {
  const payload = await read(COOKIE);
  if (typeof payload?.sid === "string") await db.session.deleteMany({ where: { id: payload.sid } });
  (await cookies()).delete(COOKIE);
}

/** Current user, or null. Suspended accounts are treated as signed out. Cached per request. */
export const getUser = cache(async () => {
  const payload = await read(COOKIE);
  if (!payload || typeof payload.uid !== "string") return null;
  const sid = typeof payload.sid === "string" ? payload.sid : null;
  try {
    const found = await db.user.findUnique({ where: { id: payload.uid }, include: { group: true, sessions: { where: { id: sid ?? "" }, select: { expiresAt: true, lastSeenAt: true } } } });
    if (!found) return null;
    const { sessions, ...user } = found;
    // Cookies issued before sessions were numbered count as 0, so nobody is signed out by the upgrade.
    if (user.status !== "ACTIVE" || user.sessionEpoch !== (payload.v ?? 0)) return null;
    // Cookies from before sessions were listed have no session id. They run out within 30 days.
    if (sid) {
      const session = sessions[0];
      if (!session || session.expiresAt < new Date()) return null;
      if (Date.now() - session.lastSeenAt.getTime() > TOUCH_MS) {
        void db.session.updateMany({ where: { id: sid }, data: { lastSeenAt: new Date() } }).catch(() => {});
      }
    }
    return { ...user, sessionId: sid };
  } catch {
    return null;
  }
});

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;

// ---------- Two-step sign-in: remembered between the password and the code ----------

export async function startSecondStep(userId: string, next: string) {
  (await cookies()).set(STEP_COOKIE, await sign({ step: userId, next }, STEP_MAX_AGE), cookieOptions(STEP_MAX_AGE));
}

export async function pendingSecondStep(): Promise<{ userId: string; next: string } | null> {
  const payload = await read(STEP_COOKIE);
  return typeof payload?.step === "string" ? { userId: payload.step, next: String(payload.next ?? "/dashboard") } : null;
}

export async function endSecondStep() {
  (await cookies()).delete(STEP_COOKIE);
}

// ---------- Guards ----------

export const isStaff = (u: { role: string }) => isStaffRole(u.role);

export async function requireUser(next = "/dashboard") {
  const user = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

/** With REQUIRE_ADMIN_2FA=true, staff must switch two-step sign-in on before the admin area opens. */
export const needsTwoStep = (user: { totpEnabledAt: Date | null }) => env.requireStaffTwoStep && !user.totpEnabledAt;

/** Any role with an admin area. Pages and actions should ask for the exact permission instead. */
export async function requireStaff() {
  const user = await requireUser("/admin");
  if (!isStaff(user)) redirect("/dashboard");
  if (needsTwoStep(user)) redirect("/profile/two-step?error=two_step_required");
  return user;
}

export async function requirePermission(permission: Permission) {
  const user = await requireStaff();
  if (!can(user, permission)) redirect("/admin?error=no_permission");
  return user;
}

export async function requireAdmin() {
  const user = await requireStaff();
  if (user.role !== "ADMIN") redirect("/admin?error=admin_only");
  return user;
}

/** For downloads, which answer with an error instead of redirecting. */
export async function apiUser(permission: Permission) {
  const user = await getUser();
  return user && can(user, permission) && !needsTwoStep(user) ? user : null;
}
