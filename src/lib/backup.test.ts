import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { TEST_DB } from "@/test/pg";

// A backup is taken before a release, so the live database is then behind the code that backs it up.
const work = mkdtempSync(join(tmpdir(), "rwmc-backup-test-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const node = (args: string[], cwd: string, env: Record<string, string>) => spawnSync(process.execPath, args, { cwd, encoding: "utf8", env: { ...process.env, ...env } });

describe("backup", () => {
  it("reads a database that is a migration behind, and the file restores into the new one", async () => {
    // The release before this one: the same migrations without the newest.
    cpSync(resolve("prisma"), join(work, "prisma"), { recursive: true });
    const folder = join(work, "prisma/migrations");
    const newest = readdirSync(folder).filter((name) => statSync(join(folder, name)).isDirectory()).sort().at(-1)!;
    rmSync(join(folder, newest), { recursive: true });

    const database = `old_${Math.random().toString(36).slice(2, 10)}`;
    const server = new PrismaClient({ datasourceUrl: TEST_DB });
    await server.$executeRawUnsafe(`CREATE DATABASE ${database}`);
    await server.$disconnect();
    const url = TEST_DB.replace(/[^/]+$/, database);

    const migrated = node([resolve("node_modules/prisma/build/index.js"), "migrate", "deploy", "--schema", join(work, "prisma/schema.prisma")], work, { DATABASE_URL: url });
    expect(migrated.status, migrated.stderr).toBe(0);
    const db = new PrismaClient({ datasourceUrl: url });
    // Plain SQL: the current client would fill in columns this older database does not have.
    await db.$executeRaw`INSERT INTO "User" ("id", "name", "email") VALUES ('old-member', 'Old Member', 'old@example.test')`;
    await db.$disconnect();

    const env = { DATABASE_URL: url, BACKUP_PASSPHRASE: "only for this test" };
    const made = node([resolve("scripts/backup.mjs"), "create"], work, env);
    expect(made.status, made.stderr).toBe(0);
    const file = join(work, "backups", readdirSync(join(work, "backups"))[0]);
    const checked = node([resolve("scripts/backup.mjs"), "verify", file], process.cwd(), env);
    expect(checked.stdout, checked.stderr).toContain("restores completely");
  }, 120_000);
});
