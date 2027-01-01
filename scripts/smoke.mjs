// End-to-end check of the built site over HTTP, the way a browser without JavaScript uses it: real server, real
// database (a throwaway one), real forms. Run `npm run build` first, then `npm run smoke`.
import { createHash, createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { run, runSync } from "./bin.mjs";
import { startLocalPostgres } from "./local-db.mjs";

const PORT = 3199;
const PG_PORT = 54332;
const BASE = `http://localhost:${PORT}`;
// The host is written as [::1] because the production start-up check refuses "localhost" database addresses.
const DATABASE_URL = `postgresql://postgres:postgres@[::1]:${PG_PORT}/smoke?schema=public`;
const env = {
  ...process.env, NODE_ENV: "production", DATABASE_URL, APP_URL: "https://smoke.test", SESSION_SECRET: "smoke-only-secret-0123456789abcdef0123456789",
  RESEND_API_KEY: "", RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "", PHONEPE_CLIENT_ID: "", PHONEPE_CLIENT_SECRET: "",
  STRAVA_CLIENT_ID: "", STRAVA_CLIENT_SECRET: "", ADMIN_EMAILS: "", REPORT_EMAILS: "off", NEXT_TELEMETRY_DISABLED: "1",
};

/** A tiny browser: keeps cookies, follows redirects, and submits the page's own forms. */
function browser() {
  const jar = new Map();
  async function go(path, init = {}) {
    let url = new URL(path, BASE);
    let { method = "GET", body, headers = {} } = init;
    for (let hop = 0; hop < 8; hop++) {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await fetch(url, { method, body, redirect: "manual", headers: { origin: BASE, ...(cookie ? { cookie } : {}), ...headers } });
      for (const line of res.headers.getSetCookie()) {
        const [name, ...rest] = line.split(";")[0].split("=");
        if (rest.join("=")) jar.set(name, rest.join("=")); else jar.delete(name);
      }
      const location = res.headers.get("location");
      if (!location || res.status < 300 || res.status > 399) return { status: res.status, path: url.pathname, query: url.search, html: await res.text(), headers: res.headers };
      url = new URL(location, url);
      if (url.hostname === "smoke.test") url = new URL(url.pathname + url.search, BASE); // the site's public address
      if (res.status !== 307 && res.status !== 308) { method = "GET"; body = undefined; }
    }
    throw new Error(`too many redirects from ${path}`);
  }
  const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  /** Fills in the first form on the page that contains `marker`, and sends it. */
  async function submit(page, marker, fields = {}) {
    const html = [...page.html.matchAll(/<form\b[\s\S]*?<\/form>/g)].map((m) => m[0]).find((f) => f.includes(marker));
    if (!html) throw new Error(`no form containing "${marker}" on ${page.path}`);
    const data = new FormData();
    for (const [tag] of html.matchAll(/<input\b[^>]*>/g)) {
      const attr = (n) => { const m = tag.match(new RegExp(`\\s${n}="([^"]*)"`)); return m ? decode(m[1]) : undefined; };
      if (attr("type") === "hidden" && attr("name")) data.append(attr("name"), attr("value") ?? "");
    }
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    return go(page.path + page.query, { method: "POST", body: data });
  }
  return { go, submit, jar };
}

let passed = 0;
const failures = [];
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok    ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL  ${name}: ${e.message}`);
  }
}
const expect = (ok, message) => { if (!ok) throw new Error(message); };
const istInput = (d) => new Date(d.getTime() + 330 * 60 * 1000).toISOString().slice(0, 16);

/** What an authenticator app shows for a key, `ahead` half-minutes from now. */
function appCode(key, ahead = 0) {
  let bits = "";
  for (const c of key) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0");
  const secret = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + ahead));
  const mac = createHmac("sha1", secret).update(counter).digest();
  const at = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const dir = mkdtempSync(join(tmpdir(), "rwmc-smoke-"));
const pg = await startLocalPostgres({ dir, port: PG_PORT, database: "smoke" });
let server;
let logs = "";
try {
  if (!pg.started) throw new Error(`port ${PG_PORT} is already in use`);
  const migrate = runSync("prisma", ["migrate", "deploy"], { env, encoding: "utf8" });
  if (migrate.status !== 0) throw new Error(migrate.stderr);
  server = run("next", ["start", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (d) => { logs += d; });
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
    if (i > 100 || server.exitCode !== null) throw new Error("the site did not start");
    await new Promise((r) => setTimeout(r, 300));
  }

  const admin = browser();
  const member = browser();
  const visitor = browser();
  const person = (name, email) => ({ name, email, password: "smoke-pass-123", confirm: "smoke-pass-123", dateOfBirth: "1990-01-15", phone: "9876543210", address: "12 Test Lane, Sector 1", city: "Gurugram", state: "Haryana", pincode: "122001", tshirtSize: "M", consent: "on" });
  const startsAt = istInput(new Date(Date.now() + 30 * 86400000));
  const eventFields = (title, extra = {}) => ({ title, type: "GROUP_RUN", status: "PUBLISHED", startsAt, location: "Test Park", priceInr: "0", hue: "20", description: "A short run for the automated check.", ...extra });

  await check("health check answers", async () => expect((await visitor.go("/api/health")).html.includes('"ok"'), "not ok"));

  await check("pages carry a script policy and every inline script has its nonce", async () => {
    const page = await visitor.go("/");
    const policy = page.headers.get("content-security-policy") ?? "";
    const nonce = policy.match(/'nonce-([^']+)'/)?.[1];
    expect(page.status === 200 && nonce, "no policy");
    const inline = [...page.html.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]).filter((a) => !/\ssrc=|ld\+json/.test(a));
    expect(inline.length > 0 && inline.every((a) => a.includes(`nonce="${nonce}"`)), "an inline script has no nonce");
    expect(page.headers.get("strict-transport-security")?.includes("max-age"), "no HSTS");
  });

  await check("public pages load", async () => {
    for (const path of ["/events", "/leaderboard", "/news", "/about", "/contact", "/join", "/programs", "/faq", "/privacy", "/terms", "/refunds", "/login", "/signup"]) expect((await visitor.go(path)).status === 200, `${path} failed`);
    expect((await visitor.go("/no-such-page")).status === 404, "no 404");
  });

  await check("signed-out visitors are sent to log in", async () => {
    for (const path of ["/dashboard", "/admin", "/profile"]) expect((await visitor.go(path)).path === "/login", `${path} was not protected`);
    for (const path of ["/admin/members/export", "/admin/payments/export"]) expect((await visitor.go(path)).status === 403, `${path} was not refused`);
  });

  await check("the first account becomes the administrator", async () => {
    const after = await admin.submit(await admin.go("/signup"), 'name="confirm"', person("Asha Admin", "admin@example.test"));
    expect(after.path === "/dashboard", `landed on ${after.path}`);
    expect((await admin.go("/admin")).path === "/admin", "not an admin");
  });

  await check("a second account is an ordinary member, kept out of the admin area", async () => {
    const after = await member.submit(await member.go("/signup"), 'name="confirm"', person("Meera Member", "member@example.test"));
    expect(after.path === "/dashboard", `landed on ${after.path}`);
    expect((await member.go("/admin/members")).path === "/dashboard", "a member reached the admin area");
  });

  let slug;
  await check("an admin creates an event and it is listed", async () => {
    const after = await admin.submit(await admin.go("/admin/events/new"), 'name="title"', eventFields("Smoke Club Run"));
    expect(after.path.startsWith("/admin/events/") && after.query.includes("ok="), `landed on ${after.path}${after.query}`);
    expect((await visitor.go("/events")).html.includes("Smoke Club Run"), "not listed");
    slug = "smoke-club-run";
  });

  await check("a member registers for it", async () => {
    const after = await member.submit(await member.go(`/events/${slug}`), "Register now");
    const page = await member.go(after.path);
    expect(page.html.includes("You&#x27;re going"), "not registered");
  });

  await check("a member logs a run and sees it", async () => {
    const after = await member.submit(await member.go("/activities/new"), 'name="distanceKm"', { name: "Smoke morning run", sportType: "Run", startDate: istInput(new Date(Date.now() - 3600_000)), distanceKm: "5", minutes: "30" });
    expect(after.path.startsWith("/activities/"), `landed on ${after.path}`);
    expect((await member.go("/activities")).html.includes("Smoke morning run"), "not listed");
  });

  await check("a visitor registers on an open form and gets a private confirmation page", async () => {
    await admin.submit(await admin.go("/admin/events/new"), 'name="title"', eventFields("Smoke Open Run", { openForm: "on" }));
    const after = await visitor.submit(await visitor.go("/events/smoke-open-run"), 'name="website"', { name: "Ravi Runner", email: "ravi@example.test", phone: "9812345678", gender: "Male" });
    expect(after.path.startsWith("/events/smoke-open-run/registered/"), `landed on ${after.path}`);
    expect(after.html.includes("Ravi Runner"), "no confirmation");
  });

  await check("logging out ends the session, and a wrong password is refused", async () => {
    await member.submit(await member.go("/dashboard"), "Sign out");
    expect((await member.go("/dashboard")).path === "/login", "still signed in");
    const bad = await member.submit(await member.go("/login"), 'name="password"', { email: "member@example.test", password: "wrong-pass-123" });
    expect(bad.path === "/login" && !member.jar.has("session"), "signed in with a wrong password");
    const good = await member.submit(await member.go("/login"), 'name="password"', { email: "member@example.test", password: "smoke-pass-123" });
    expect(good.path === "/dashboard", `landed on ${good.path}`);
  });

  await check("payment and Strava callbacks reject forged or oversized requests", async () => {
    const post = (path, body, headers = {}) => visitor.go(path, { method: "POST", body, headers: { "content-type": "application/json", ...headers } });
    expect((await post("/api/razorpay/webhook", "{}", { "x-razorpay-signature": "0".repeat(64) })).status === 400, "forged payment accepted");
    expect((await post("/api/razorpay/webhook", "x".repeat(200_000))).status === 413, "large body accepted");
    expect((await post("/api/strava/webhook", "{}")).status === 400, "bad event accepted");
  });

  await check("a member downloads their data, only with their password", async () => {
    const download = (password) => member.go("/profile/export", { method: "POST", body: new URLSearchParams({ password }).toString(), headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect((await download("wrong-pass-123")).query.includes("export_denied"), "a wrong password was accepted");
    const file = await download("smoke-pass-123");
    expect(file.headers.get("content-disposition")?.includes("attachment") && file.html.includes("member@example.test"), "no data file");
    expect(!/passwordHash|totpSecret|recoveryHashes|adminNotes/.test(file.html), "the file holds something private to the club");
  });

  await check("two-step sign-in asks for a code, and a recovery code works once", async () => {
    const setup = await member.submit(await member.go("/profile/two-step"), 'id="start-password"', { password: "smoke-pass-123" });
    const key = /<code[^>]*>([A-Z2-7 ]{16,})<\/code>/.exec(setup.html)?.[1].replaceAll(" ", "");
    expect(key, "no setup key shown");
    const done = await member.submit(setup, 'id="code"', { code: appCode(key) });
    const codes = [...done.html.matchAll(/<li>([a-z0-9]{4,6}-[a-z0-9]{4,6})<\/li>/g)].map((m) => m[1]);
    expect(codes.length === 8, `expected 8 recovery codes, saw ${codes.length}`);
    const signIn = async () => {
      await member.submit(await member.go("/dashboard"), "Sign out");
      const page = await member.submit(await member.go("/login"), 'name="password"', { email: "member@example.test", password: "smoke-pass-123" });
      expect(page.path === "/login/verify" && !member.jar.has("session"), `signed in without a code (${page.path})`);
      return page;
    };
    // The code used to switch it on is spent, so the next one is sent (the clock allows half a minute either way).
    const wrong = await member.submit(await signIn(), 'name="code"', { code: "000000" });
    expect(wrong.query.includes("bad_code") && !member.jar.has("session"), "a wrong code was accepted");
    expect((await member.submit(wrong, 'name="code"', { code: appCode(key, 1) })).path === "/dashboard", "the app's code was refused");
    expect((await member.submit(await signIn(), 'name="code"', { code: codes[0] })).query.includes("recovery_used"), "a recovery code was refused");
    expect((await member.submit(await signIn(), 'name="code"', { code: codes[0] })).path === "/login/verify", "a recovery code worked twice");
    expect((await member.submit(await member.go("/login/verify"), 'name="code"', { code: codes[1] })).path === "/profile/two-step", "could not sign in again");
  });

  await check("someone under 18 waits until a parent or guardian agrees", async () => {
    const kid = browser();
    const born = `${new Date().getFullYear() - 17}-01-01`;
    const after = await kid.submit(await kid.go("/signup"), 'name="confirm"', { ...person("Kiran Kid", "kid@example.test"), dateOfBirth: born, guardianName: "Pat Parent", guardianEmail: "parent@example.test" });
    expect(after.path === "/guardian-pending", `landed on ${after.path}`);
    for (const path of ["/dashboard", "/activities/new"]) expect((await kid.go(path)).path === "/guardian-pending", `${path} was open`);
    // The real link is only ever emailed, so the test gives the request one it knows.
    const token = "smoke-guardian-link-0123456789";
    const db = new PrismaClient({ datasourceUrl: DATABASE_URL });
    try {
      const changed = await db.guardianRequest.updateMany({ where: { user: { email: "kid@example.test" } }, data: { tokenHash: createHash("sha256").update(token).digest("hex") } });
      expect(changed.count === 1, "no consent request was made");
    } finally {
      await db.$disconnect();
    }
    const ask = await visitor.go(`/guardian/${token}`);
    expect(ask.html.includes("Kiran Kid"), "the consent page does not name the child");
    const agreed = await visitor.submit(ask, 'name="agree"', { name: "Pat Parent", agree: "on" });
    expect(agreed.path === "/guardian/done", `landed on ${agreed.path}`);
    expect((await kid.go("/dashboard")).path === "/dashboard", "still shut out after consent");
    expect((await visitor.go(`/guardian/${token}`)).html.includes("Link expired"), "the link works twice");
  });

  await check("an entrant under 18 needs a parent's agreement on the event page", async () => {
    await admin.submit(await admin.go("/admin/events/new"), 'name="title"', eventFields("Smoke Youth Run", { openForm: "on", askDob: "on" }));
    const entry = { name: "Young Runner", email: "young@example.test", phone: "9812345679", gender: "Female", dateOfBirth: `${new Date().getFullYear() - 14}-01-01` };
    const refused = await visitor.submit(await visitor.go("/events/smoke-youth-run"), 'name="website"', entry);
    expect(refused.path === "/events/smoke-youth-run" && refused.html.includes("a parent or guardian must agree"), "registered without agreement");
    const agreed = await visitor.submit(await visitor.go("/events/smoke-youth-run"), 'name="website"', { ...entry, guardian: "on" });
    expect(agreed.path.startsWith("/events/smoke-youth-run/registered/"), `landed on ${agreed.path}`);
  });

  await check("a support role opens only its own screens, and changes are recorded", async () => {
    const id = /href="\/admin\/members\/([^"?\/]+)"[^]{0,600}?kid@example\.test/.exec((await admin.go("/admin/members?q=kid%40example.test")).html)?.[1];
    expect(id, "member not found in the list");
    const kid = browser();
    await kid.submit(await kid.go("/login"), 'name="password"', { email: "kid@example.test", password: "smoke-pass-123" });
    await admin.submit(await admin.go(`/admin/members/${id}`), 'name="adminNotes"', { groupId: "", role: "SUPPORT", status: "ACTIVE", plan: "FREE", membershipUntil: "", adminNotes: "" });
    for (const path of ["/admin", "/admin/members", "/admin/messages"]) expect((await kid.go(path)).path === path, `support cannot open ${path}`);
    // A refused page may already be on its way, so the refusal arrives inside it. What matters is that none of its
    // content does: each of these is something only the real page would hold.
    const closed = { "/admin/payments": "/admin/payments/export", "/admin/events": "/admin/events/new", "/admin/system": "Feature switches", "/admin/activity": "Entries cannot be edited here" };
    for (const [path, content] of Object.entries(closed)) {
      const page = await kid.go(path);
      expect((page.path === "/admin" || page.html.includes("url=/admin?error=no_permission")) && !page.html.includes(content), `support opened ${path}`);
    }
    for (const path of ["/admin/members/export", "/admin/payments/export"]) expect((await kid.go(path)).status === 403, `support downloaded ${path}`);
    expect((await admin.go("/admin/system")).html.includes("Feature switches"), "no system page");
    expect((await admin.go("/admin/activity")).html.includes("Member updated"), "the change is not in the activity log");
  });

  await check("speed and error reports are taken only from the site's own pages", async () => {
    const send = (path, body, origin) => visitor.go(path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...(origin ? { origin } : {}) } });
    expect((await send("/api/vitals", { metric: "LCP", value: 900, path: "/events", device: "mobile" })).status === 204, "a timing was refused");
    expect((await send("/api/errors", { message: "smoke check of error reports", path: "/events" })).status === 204, "an error report was refused");
    expect((await send("/api/vitals", { metric: "LCP", value: 900, path: "/events", device: "mobile" }, "https://elsewhere.test")).status === 403, "another site's report was accepted");
    expect((await send("/api/errors", { message: "x", path: "/" }, "https://elsewhere.test")).status === 403, "another site's report was accepted");
    const system = (await admin.go("/admin/system")).html;
    expect(system.includes("smoke check of error reports") && system.includes("Largest content shown"), "the reports do not reach the system page");
  });

  await check("the server logged no errors", async () => expect(!/"level":"error"|TypeError|PrismaClient\w*Error/.test(logs), logs.split("\n").filter((l) => /error/i.test(l)).slice(0, 5).join(" | ")));
} catch (e) {
  failures.push("setup");
  console.log(`  FAIL  setup: ${e.message}\n${logs.slice(-2000)}`);
} finally {
  if (server && server.exitCode === null) {
    const gone = new Promise((r) => server.once("exit", r));
    server.kill("SIGTERM");
    await gone;
  }
  await pg.stop();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exitCode = failures.length ? 1 : 0; // not process.exit: the database needs to finish stopping
