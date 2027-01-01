// Small load generator, no dependencies. For a local or staging copy of the site, never the live one without agreement.
//   node scripts/load-test.mjs --url http://localhost:3100/ --url http://localhost:3100/events --concurrency 25 --duration 30
// Options: --cookie "session=..."   --allow-host staging.example.com   --label spike
import http from "node:http";
import https from "node:https";

const args = process.argv.slice(2);
const all = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const one = (name, fallback) => all(name)[0] ?? fallback;

const urls = all("url").map((u) => new URL(u));
if (urls.length === 0) {
  console.error("Give at least one --url.");
  process.exit(1);
}
const allowed = new Set(["localhost", "127.0.0.1", "[::1]", ...all("allow-host")]);
const refused = urls.find((u) => !allowed.has(u.hostname));
if (refused) {
  console.error(`Refusing to load-test ${refused.hostname}. Add --allow-host ${refused.hostname} only if you own it and mean to.`);
  process.exit(1);
}

const concurrency = Number(one("concurrency", 10));
const seconds = Number(one("duration", 20));
const cookie = one("cookie", "");
const agents = { "http:": new http.Agent({ keepAlive: true }), "https:": new https.Agent({ keepAlive: true }) };

const times = [];
const statuses = new Map();
let errors = 0;
const errorCodes = new Map();
let bytes = 0;

const hit = (url) =>
  new Promise((resolve) => {
    const started = performance.now();
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.get(url, { agent: agents[url.protocol], headers: { "Accept-Encoding": "gzip", ...(cookie ? { Cookie: cookie } : {}) }, timeout: 30000 }, (res) => {
      res.on("data", (c) => (bytes += c.length));
      res.on("end", () => {
        times.push(performance.now() - started);
        statuses.set(res.statusCode, (statuses.get(res.statusCode) ?? 0) + 1);
        resolve();
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (e) => {
      errors++;
      const code = e.code ?? e.message;
      errorCodes.set(code, (errorCodes.get(code) ?? 0) + 1);
      resolve();
    });
  });

const until = Date.now() + seconds * 1000;
let n = 0;
const started = performance.now();
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (Date.now() < until) await hit(urls[n++ % urls.length]);
  }),
);
const elapsed = (performance.now() - started) / 1000;

times.sort((a, b) => a - b);
const pct = (p) => Math.round(times[Math.min(times.length - 1, Math.floor((p / 100) * times.length))] ?? 0);
console.log(
  JSON.stringify(
    {
      label: one("label", "load"),
      concurrency,
      seconds: Math.round(elapsed),
      requests: times.length,
      perSecond: +(times.length / elapsed).toFixed(1),
      p50: pct(50),
      p90: pct(90),
      p95: pct(95),
      p99: pct(99),
      max: Math.round(times.at(-1) ?? 0),
      statuses: Object.fromEntries(statuses),
      errors,
      errorCodes: Object.fromEntries(errorCodes),
      mbReceived: +(bytes / 1048576).toFixed(1),
    },
    null,
    1,
  ),
);
for (const a of Object.values(agents)) a.destroy();
