import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { setupTestSchema } from "@/test/pg";

// Migrations run by themselves on every deploy, against real members' data.
const DIR = resolve(process.cwd(), "prisma/migrations");
const migrations = readdirSync(DIR).filter((name) => statSync(join(DIR, name)).isDirectory()).sort();

/** Statements that can lose or rewrite data. */
const RISKY = /\b(DROP\s+(TABLE|COLUMN|SCHEMA|DATABASE|TYPE)|TRUNCATE|DELETE\s+FROM|RENAME|SET\s+DATA\s+TYPE)\b|^\s*UPDATE\s/im;
/** Each entry was read and found safe. Adding one needs the same look, and the owner's approval if data can be lost. */
const REVIEWED: Record<string, string> = {
  "20261211010000_addon_payment_link": "Fills the column it adds, on the one seeded event.",
  "20261211020000_addon_button": "Fills the column it adds and clears the link it replaces, on the one seeded event.",
  "20261229020000_event_banner": "Fills the column it adds, on the one seeded event.",
  "20261231010000_strava_activity_id": "Widens Activity.stravaId to BIGINT; no value changes.",
};

describe("database migrations", () => {
  it.each(migrations)("%s does not drop or rewrite data", (name) => {
    const sql = readFileSync(join(DIR, name, "migration.sql"), "utf8").replace(/--.*$/gm, "");
    if (!REVIEWED[name]) expect(sql).not.toMatch(RISKY);
  });

  it("add up to the schema, so nothing was changed without a migration", () => {
    setupTestSchema();
    const result = spawnSync(process.execPath, [resolve(process.cwd(), "node_modules/prisma/build/index.js"), "migrate", "diff", "--from-url", process.env.DATABASE_URL!, "--to-schema-datamodel", "prisma/schema.prisma", "--exit-code"], { encoding: "utf8", env: process.env });
    // Exit code 2 means the two differ; the output says how.
    expect({ status: result.status, output: result.status === 0 ? "" : result.stdout + result.stderr }).toEqual({ status: 0, output: "" });
  }, 60_000);
});
