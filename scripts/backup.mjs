// Backups of the club's data, and proof that they restore.
//
//   npm run backup                      write backups/runwithme-<time>.backup from DATABASE_URL
//   npm run backup:verify -- <file>     restore it into a throwaway local database and compare every table
//   npm run restore -- <file>           load it into RESTORE_DATABASE_URL, which must have no members yet
//
// The file holds members' personal details, so it is encrypted with BACKUP_PASSPHRASE (12 characters or more).
// Keep the passphrase somewhere safe: without it the backup cannot be read. Never commit a backup.
//
// A database that is a release behind the code can still be backed up: only the tables and columns it has are read.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { Prisma, PrismaClient } from "@prisma/client";
import { runSync } from "./bin.mjs";
import { startLocalPostgres } from "./local-db.mjs";

const MAGIC = Buffer.from("RWMCBK1\n");
// Short-lived by nature: queued mail and work, sign-ins, one-time links and monitoring readings mean nothing after a
// disaster. Members sign in again, and a guardian can be asked again.
const SKIP = new Set(["EmailOutbox", "PasswordResetToken", "Session", "GuardianRequest", "Job", "WebVital", "ErrorReport"]);

/** Every table, parents before the tables that point at them, taken from the schema so new ones are never missed. */
function tables() {
  const models = Prisma.dmmf.datamodel.models.filter((m) => !SKIP.has(m.name));
  const ordered = [];
  const seen = new Set();
  const visit = (m, chain) => {
    if (seen.has(m.name)) return;
    if (chain.includes(m.name)) throw new Error(`Tables point at each other in a circle: ${[...chain, m.name].join(" -> ")}`);
    for (const f of m.fields) {
      if (f.kind !== "object" || !f.relationFromFields?.length || f.type === m.name) continue;
      const parent = models.find((x) => x.name === f.type);
      if (parent) visit(parent, [...chain, m.name]);
    }
    seen.add(m.name);
    ordered.push({
      name: m.name,
      table: m.dbName ?? m.name,
      fields: m.fields.filter((f) => f.kind !== "object").map((f) => ({ name: f.name, column: f.dbName ?? f.name })),
      delegate: m.name[0].toLowerCase() + m.name.slice(1),
      id: m.fields.find((f) => f.isId).name,
      dates: m.fields.filter((f) => f.type === "DateTime").map((f) => f.name),
      bigints: m.fields.filter((f) => f.type === "BigInt").map((f) => f.name),
    });
  };
  models.forEach((m) => visit(m, []));
  return ordered;
}

const toJson = (value) => JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v));

/** The tables this database really has, each with its columns. */
async function columnsOf(db) {
  const found = await db.$queryRaw`SELECT table_name AS "table", column_name AS "column" FROM information_schema.columns WHERE table_schema = current_schema()`;
  const have = new Map();
  for (const { table, column } of found) have.set(table, (have.get(table) ?? new Set()).add(column));
  return have;
}

/** Reads everything from one moment in time, so the tables agree with each other. */
async function readAll(db) {
  return db.$transaction(async (tx) => {
    const data = {};
    const have = await columnsOf(tx);
    for (const t of tables()) {
      const columns = have.get(t.table);
      if (!columns) continue;
      const select = Object.fromEntries(t.fields.filter((f) => columns.has(f.column)).map((f) => [f.name, true]));
      const rows = [];
      for (let skip = 0; ; skip += 5000) {
        const page = await tx[t.delegate].findMany({ select, orderBy: { [t.id]: "asc" }, skip, take: 5000 });
        rows.push(...page);
        if (page.length < 5000) break;
      }
      data[t.name] = rows;
    }
    return data;
  }, { isolationLevel: "RepeatableRead", maxWait: 10_000, timeout: 600_000 });
}

async function writeAll(db, data) {
  const order = tables();
  await db.$transaction(async (tx) => {
    // A new database already holds the events that migrations create; they come back from the backup.
    for (const t of [...order].reverse()) await tx[t.delegate].deleteMany();
    for (const t of order) {
      const rows = (data[t.name] ?? []).map((row) => {
        const out = { ...row };
        // A column added after the backup was made is absent here, and the database fills in its default.
        for (const k of t.dates) if (out[k] != null) out[k] = new Date(out[k]);
        for (const k of t.bigints) if (out[k] != null) out[k] = BigInt(out[k]);
        return out;
      });
      for (let i = 0; i < rows.length; i += 1000) await tx[t.delegate].createMany({ data: rows.slice(i, i + 1000) });
    }
  }, { maxWait: 10_000, timeout: 1_800_000 });
}

/**
 * One fingerprint per table held in `like`, over the columns it holds, to compare a restored copy with the file. The
 * restored database may have more tables and columns than an older backup; those are not part of the comparison.
 */
const fingerprints = (data, like = data) => Object.fromEntries(Object.entries(like).map(([name, wanted]) => {
  const columns = Object.keys(wanted[0] ?? {});
  const rows = (data[name] ?? []).map((row) => Object.fromEntries(columns.map((c) => [c, row[c]])));
  return [name, { rows: rows.length, hash: createHash("sha256").update(toJson(rows)).digest("hex") }];
}));

function passphrase() {
  const p = process.env.BACKUP_PASSPHRASE ?? "";
  if (p.length < 12) throw new Error("Set BACKUP_PASSPHRASE to a passphrase of 12 characters or more.");
  return p;
}

function seal(bytes, secret) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", scryptSync(secret, salt, 32), iv);
  const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

function readBackup(file) {
  const raw = readFileSync(file);
  if (!raw.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("This is not an encrypted club backup.");
  let at = MAGIC.length;
  const next = (n) => raw.subarray(at, (at += n));
  const salt = next(16);
  const iv = next(12);
  const tag = next(16);
  const decipher = createDecipheriv("aes-256-gcm", scryptSync(passphrase(), salt, 32), iv);
  decipher.setAuthTag(tag);
  let plain;
  try {
    plain = Buffer.concat([decipher.update(raw.subarray(at)), decipher.final()]);
  } catch {
    throw new Error("Wrong passphrase, or the file is damaged.");
  }
  return JSON.parse(gunzipSync(plain).toString("utf8"));
}

const host = (url) => { try { return new URL(url).host; } catch { return "the database"; } };
const count = (prints) => Object.values(prints).reduce((sum, t) => sum + t.rows, 0);

function migrate(url) {
  const r = runSync("prisma", ["migrate", "deploy"], { env: { ...process.env, DATABASE_URL: url }, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`Could not prepare the database:\n${r.stderr}`);
}

async function create() {
  const secret = passphrase();
  const db = new PrismaClient();
  try {
    console.log(`Backing up ${host(process.env.DATABASE_URL)} ...`);
    const data = await readAll(db);
    const file = `backups/runwithme-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}.backup`;
    mkdirSync("backups", { recursive: true, mode: 0o700 });
    const sealed = seal(gzipSync(toJson({ format: 1, createdAt: new Date().toISOString(), data })), secret);
    writeFileSync(file, sealed, { mode: 0o600 });
    const prints = fingerprints(data);
    console.log(Object.entries(prints).map(([name, t]) => `  ${name}: ${t.rows}`).join("\n"));
    console.log(`Wrote ${file} (${(sealed.length / 1024 / 1024).toFixed(2)} MB, ${count(prints)} rows). Now check it: npm run backup:verify -- ${file}`);
  } finally {
    await db.$disconnect();
  }
}

async function verify(file) {
  const backup = readBackup(file);
  const dir = mkdtempSync(join(tmpdir(), "rwmc-restore-"));
  const port = 54334;
  const pg = await startLocalPostgres({ dir, port, database: "restore_check" });
  const url = `postgresql://postgres:postgres@localhost:${port}/restore_check?schema=public`;
  try {
    if (!pg.started) throw new Error(`Port ${port} is already in use.`);
    migrate(url);
    const db = new PrismaClient({ datasourceUrl: url });
    try {
      await writeAll(db, backup.data);
      const [wanted, got] = [fingerprints(backup.data), fingerprints(await readAll(db), backup.data)];
      const bad = Object.keys(wanted).filter((name) => wanted[name].hash !== got[name].hash);
      if (bad.length) throw new Error(`Restored copy differs in: ${bad.join(", ")}`);
      console.log(`Verified: the backup of ${backup.createdAt} restores completely (${count(got)} rows in ${Object.keys(got).length} tables match).`);
    } finally {
      await db.$disconnect();
    }
  } finally {
    await pg.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}

async function restore(file) {
  const url = process.env.RESTORE_DATABASE_URL;
  if (!url) throw new Error("Set RESTORE_DATABASE_URL to the new, empty database. DATABASE_URL is never used for restoring.");
  const backup = readBackup(file);
  migrate(url);
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    if ((await db.user.count()) > 0) throw new Error(`Refusing: ${host(url)} already has members. Restore only into a new database.`);
    await writeAll(db, backup.data);
    console.log(`Restored ${count(fingerprints(backup.data))} rows into ${host(url)}.`);
  } finally {
    await db.$disconnect();
  }
}

const [command, file] = process.argv.slice(2);
try {
  if (command === "create") await create();
  else if (command === "verify" && file) await verify(file);
  else if (command === "restore" && file) await restore(file);
  else throw new Error("Usage: node scripts/backup.mjs create | verify <file> | restore <file>");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
