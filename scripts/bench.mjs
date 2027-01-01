// Local performance benchmark. It only ever touches its own "rwmc_bench" database on the local Postgres,
// never the development data, and sends no email and takes no payments.
//
//   node scripts/bench.mjs seed     create and fill the bench database (does nothing if already filled)
//   npm run build                   build the site
//   node scripts/bench.mjs serve    run that build against the bench database on http://localhost:3100
//   node scripts/bench.mjs pages    (second terminal) time each page and count its database queries
import { randomBytes, scryptSync } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { gunzipSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";
import EmbeddedPostgres from "embedded-postgres";
import { run, runSync } from "./bin.mjs";
import { DEV_PORT, startLocalPostgres } from "./local-db.mjs";

const PORT = Number(process.env.BENCH_PORT || 3100);
const DB_NAME = "rwmc_bench";
// [::1] is this machine too, and passes the production start-up check that refuses "localhost".
const DB_URL = `postgresql://postgres:postgres@[::1]:${DEV_PORT}/${DB_NAME}?schema=public`;
const OUT = ".bench";
const PG_LOG = `${OUT}/postgres.log`;
// Used only by this local benchmark to sign its own test sessions.
const SECRET = "bench-only-secret-for-local-measurements-0123456789";
const PASSWORD = "bench-password-123";

mkdirSync(OUT, { recursive: true });
const command = process.argv[2];

async function ensureDatabase() {
  const admin = new PrismaClient({ datasourceUrl: DB_URL.replace(`/${DB_NAME}?`, "/postgres?") });
  try {
    const found = await admin.$queryRawUnsafe(`SELECT 1 FROM pg_database WHERE datname = '${DB_NAME}'`);
    if (found.length === 0) await admin.$executeRawUnsafe(`CREATE DATABASE ${DB_NAME}`);
  } finally {
    await admin.$disconnect();
  }
  const migrated = runSync("prisma", ["migrate", "deploy"], { stdio: "pipe", env: { ...process.env, DATABASE_URL: DB_URL } });
  if (migrated.status !== 0) throw new Error(String(migrated.stderr));
}

// ---------- seed ----------

let state = 20261231;
const rnd = () => { state |= 0; state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (a, b) => Math.floor(a + rnd() * (b - a + 1));
const DAY = 86400000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);
const FIRST = ["Aarav", "Diya", "Rohan", "Isha", "Kabir", "Anaya", "Vikram", "Meera", "Arjun", "Sara", "Neil", "Tara", "Dev", "Nisha", "Omar", "Priya"];
const LAST = ["Sharma", "Iyer", "Khan", "Das", "Mehta", "Nair", "Singh", "Rao", "Gupta", "Bose", "Patel", "Menon"];
const CITY = ["Delhi", "Mumbai", "Pune", "Bengaluru", "Chennai", "Jaipur", "Kochi", "Indore"];

async function insert(model, rows) {
  for (let i = 0; i < rows.length; i += 4000) await model.createMany({ data: rows.slice(i, i + 4000) });
}

async function seed() {
  const pg = await startLocalPostgres();
  await ensureDatabase();
  const db = new PrismaClient({ datasourceUrl: DB_URL });
  if ((await db.user.count()) > 0) {
    console.log("The bench database already has data.");
  } else {
    const salt = randomBytes(16);
    const passwordHash = `scrypt$${salt.toString("base64")}$${scryptSync(PASSWORD, salt, 64).toString("base64")}`;
    const groups = ["Easy", "Steady", "Fast", "Trail", "Weekend"].map((name, i) => ({ id: `bg${i}`, name, paceLabel: `${4 + i}:00 /km` }));
    await insert(db.group, groups);

    const users = Array.from({ length: 3000 }, (_, i) => ({
      id: `bu${i}`,
      email: i === 0 ? "admin@bench.test" : i === 1 ? "coach@bench.test" : i === 2 ? "power@bench.test" : `member${i}@bench.test`,
      name: `${pick(FIRST)} ${pick(LAST)}`,
      passwordHash,
      role: i === 0 ? "ADMIN" : i === 1 ? "COACH" : "MEMBER",
      plan: i % 9 === 0 ? "MEMBER" : i % 23 === 0 ? "ELITE" : "FREE",
      city: pick(CITY),
      phone: `+9198${String(10000000 + i)}`,
      groupId: rnd() < 0.7 ? `bg${int(0, 4)}` : null,
      createdAt: daysAgo(int(0, 700)),
    }));
    await insert(db.user, users);

    const activity = (userId, age) => {
      const km = 3 + rnd() * 18;
      const movingTime = Math.round(km * (280 + rnd() * 150));
      return { userId, name: "Run", sportType: rnd() < 0.85 ? "Run" : pick(["TrailRun", "Walk", "Ride"]), startDate: new Date(Date.now() - age * DAY - int(0, 80000) * 1000), distance: Math.round(km * 1000), movingTime, elapsedTime: movingTime, elevationGain: int(0, 250), load: Math.round((movingTime / 3600) * 56) };
    };
    const acts = [];
    for (let i = 3; i < 3000; i++) for (let j = 0, n = int(10, 90); j < n; j++) acts.push(activity(`bu${i}`, int(0, 700)));
    for (let j = 0; j < 3000; j++) acts.push(activity("bu2", j % 1400));
    await insert(db.activity, acts);

    const events = Array.from({ length: 80 }, (_, i) => ({
      id: `be${i}`,
      slug: i === 60 ? "bench-open-run" : i === 61 ? "bench-club-run" : `bench-event-${i}`,
      title: i === 60 ? "Bench Open Run" : i === 61 ? "Bench Club Run" : `Bench Event ${i}`,
      description: "A run used only to measure how fast the site is. ".repeat(4),
      location: `${pick(CITY)} city park`,
      startsAt: i < 50 ? daysAgo(400 - i * 7) : new Date(Date.now() + (i === 60 || i === 61 ? 2 : i - 40) * DAY),
      capacity: i === 60 ? 5000 : i === 61 ? 1000 : null,
      openForm: i === 60,
      addonLabel: i === 60 ? "Breakfast" : null,
      addonPriceInr: i === 60 ? 300 : 0,
      createdById: "bu0",
    }));
    await insert(db.event, events);

    const regs = [];
    for (let j = 0; j < 600; j++) regs.push({ eventId: "be61", userId: `bu${j + 3}`, status: j < 560 ? "GOING" : "WAITLIST" });
    for (let e = 0; e < 60; e++) if (e !== 60) for (let j = 0, n = int(20, 120); j < n; j++) regs.push({ eventId: `be${e}`, userId: `bu${((e * 131 + j) % 2990) + 3}`, status: "GOING" });
    await insert(db.registration, regs);

    await insert(db.eventEntry, Array.from({ length: 2000 }, (_, i) => ({
      eventId: "be60", token: randomBytes(24).toString("base64url"), name: `${pick(FIRST)} ${pick(LAST)}`, email: `entry${i}@bench.test`, phone: `+9197${String(10000000 + i)}`,
      gender: pick(["Male", "Female"]), emergencyName: "Friend", emergencyPhone: "+919700000000", addon: i % 2 === 0, addonPaid: i % 3 === 0, createdAt: daysAgo(int(0, 30)),
    })));

    await insert(db.payment, Array.from({ length: 3000 }, (_, i) => ({
      userId: `bu${int(3, 2999)}`, kind: "EVENT", eventId: `be${int(0, 59)}`, description: "Bench payment", amountPaise: 30000,
      status: pick(["PAID", "PAID", "PAID", "CREATED", "FAILED"]), gatewayOrderId: `order_bench_${i}`, createdAt: daysAgo(int(0, 300)), paidAt: daysAgo(int(0, 300)),
    })));
    await insert(db.contactMessage, Array.from({ length: 1500 }, (_, i) => ({ name: "Visitor", email: `visitor${i}@bench.test`, subject: `Question ${i}`, body: "How do I join the Sunday run? ".repeat(3), status: pick(["NEW", "READ", "ARCHIVED"]), createdAt: daysAgo(int(0, 120)) })));
    await insert(db.announcement, Array.from({ length: 150 }, (_, i) => ({ title: `Update ${i}`, body: "Club news for the week. ".repeat(10), isPublic: i % 3 === 0, pinned: i < 2, authorId: "bu0", createdAt: daysAgo(i * 3) })));
    await insert(db.emailCampaign, Array.from({ length: 120 }, (_, i) => ({ createdById: "bu0", kind: "CUSTOM", audience: "All members", subject: `Newsletter ${i}`, body: "Hello", recipients: 2900, sent: 2900, createdAt: daysAgo(i * 2) })));
    await insert(db.workout, Array.from({ length: 6000 }, () => ({ userId: `bu${int(2, 400)}`, authorId: "bu1", date: new Date(Date.now() + int(-60, 30) * DAY), title: "Easy 8k" })));
    await insert(db.challenge, Array.from({ length: 8 }, (_, i) => ({ id: `bc${i}`, title: `Challenge ${i}`, description: "Run as far as you can.", startDate: daysAgo(15 + i * 30), endDate: daysAgo(-15 + i * 30), clubTarget: 100000 })));
    await db.$executeRawUnsafe("ANALYZE");
    console.log(`Filled ${DB_NAME}: ${users.length} members, ${acts.length} activities, ${regs.length} registrations, 2000 open entries.`);
  }
  await db.$disconnect();
  await pg.stop();
}

// ---------- serve ----------

async function serve() {
  if (!existsSync(".next/BUILD_ID")) throw new Error("Run `npm run build` first.");
  writeFileSync(PG_LOG, "");
  // Our own server (rather than startLocalPostgres) so that every statement is logged and can be counted.
  const pg = new EmbeddedPostgres({ databaseDir: ".pgdata", user: "postgres", password: "postgres", port: DEV_PORT, persistent: true, postgresFlags: ["-c", "timezone=UTC", "-c", "log_statement=all"], onLog: (m) => appendFileSync(PG_LOG, String(m)), onError: () => {} });
  await pg.start();
  await ensureDatabase();
  const env = {
    ...process.env, NODE_ENV: "production", DATABASE_URL: DB_URL, APP_URL: "https://bench.test", SESSION_SECRET: SECRET,
    // Explicitly empty, so nothing from .env is picked up: no email leaves and no gateway is contacted.
    RESEND_API_KEY: "", RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "", PHONEPE_CLIENT_ID: "", PHONEPE_CLIENT_SECRET: "", STRAVA_CLIENT_ID: "", STRAVA_CLIENT_SECRET: "",
    REQUIRE_STRAVA: "false", REPORT_EMAILS: "off", NEXT_TELEMETRY_DISABLED: "1",
  };
  const next = run("next", ["start", "-p", String(PORT)], { stdio: "inherit", env });
  const stop = async (code) => { try { await pg.stop(); } finally { process.exit(code ?? 0); } };
  next.on("exit", stop);
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => next.kill(sig));
}

// ---------- pages ----------

async function session(userId) {
  const { SignJWT } = await import("jose");
  const token = await new SignJWT({ uid: userId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(SECRET));
  return `session=${token}`;
}

/** One request, measured. Bytes are what crosses the wire (gzip), and time to first byte is separate from the total. */
function get(path, cookie) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const req = http.get({ host: "127.0.0.1", port: PORT, path, headers: { "Accept-Encoding": "gzip", ...(cookie ? { Cookie: cookie } : {}) } }, (res) => {
      const ttfb = performance.now() - started;
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const wire = Buffer.concat(chunks);
        const body = res.headers["content-encoding"] === "gzip" ? gunzipSync(wire) : wire;
        resolve({ status: res.statusCode, ttfb, total: performance.now() - started, wire: wire.length, raw: body.length, body: body.toString("utf8"), headers: res.headers });
      });
    });
    req.on("error", reject);
  });
}

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const logSize = () => (existsSync(PG_LOG) ? statSync(PG_LOG).size : 0);
const statements = (from) => readFileSync(PG_LOG).subarray(from).toString().split("\n").filter((l) => /LOG:\s+(execute|statement)\b/.test(l) && !/DEALLOCATE|: (BEGIN|COMMIT)/.test(l)).length;

async function pages() {
  const roles = { public: null, member: await session("bu2"), admin: await session("bu0") };
  const routes = [
    ["public", "/"], ["public", "/events"], ["public", "/events/bench-open-run"], ["public", "/events/bench-club-run"], ["public", "/leaderboard"], ["public", "/news"], ["public", "/login"],
    ["member", "/dashboard"], ["member", "/activities"], ["member", "/calendar"], ["member", "/records"], ["member", "/my-events"], ["member", "/community"],
    ["admin", "/admin"], ["admin", "/admin/members"], ["admin", "/admin/members/bu2"], ["admin", "/admin/events"], ["admin", "/admin/events/be61"], ["admin", "/admin/events/be60"], ["admin", "/admin/payments"], ["admin", "/admin/messages"], ["admin", "/admin/email"],
  ];
  const assets = new Map();
  const weigh = async (url) => {
    if (!assets.has(url)) assets.set(url, (await get(url)).wire);
    return assets.get(url);
  };
  const results = [];
  for (const [role, path] of routes) {
    await get(path, roles[role]); // warm-up
    const before = logSize();
    const first = await get(path, roles[role]);
    await new Promise((r) => setTimeout(r, 250));
    const queries = statements(before);
    const runs = [first];
    for (let i = 0; i < 6; i++) runs.push(await get(path, roles[role]));
    // Scripts and styles named in the page, plus anything preloaded through the Link header (the fonts).
    const inPage = [...first.body.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css|woff2))"/g)].map((m) => m[1]);
    const preloaded = [...String(first.headers.link ?? "").matchAll(/<(\/_next\/static\/[^>]+\.(?:js|css|woff2))>/g)].map((m) => m[1]);
    const links = [...new Set([...inPage, ...preloaded])];
    let js = 0, css = 0, font = 0;
    for (const l of links) {
      const n = await weigh(l);
      if (l.endsWith(".js")) js += n; else if (l.endsWith(".css")) css += n; else font += n;
    }
    results.push({ role, path, status: first.status, ttfbMs: Math.round(median(runs.map((r) => r.ttfb))), totalMs: Math.round(median(runs.map((r) => r.total))), htmlKb: +(first.raw / 1024).toFixed(1), htmlWireKb: +(first.wire / 1024).toFixed(1), jsKb: +(js / 1024).toFixed(1), cssKb: +(css / 1024).toFixed(1), fontKb: +(font / 1024).toFixed(1), queries });
  }
  console.table(results);
  const label = process.argv[3] ?? "latest";
  writeFileSync(`${OUT}/pages-${label}.json`, JSON.stringify(results, null, 2));
  console.log(`Saved ${OUT}/pages-${label}.json`);
}

if (command === "seed") await seed();
else if (command === "serve") await serve();
else if (command === "pages") await pages();
else console.log("Usage: node scripts/bench.mjs seed | serve | pages [label]");
