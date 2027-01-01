import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setupTestSchema } from "../test/pg";

let db: typeof import("./db").db;
let flags: typeof import("./flags");

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  flags = await import("./flags");
});
afterAll(async () => db.$disconnect());
beforeEach(async () => {
  await db.featureFlag.deleteMany();
  flags.forgetFlags();
});

describe("feature switches", () => {
  it("start as shipped and follow what an admin sets", async () => {
    expect(await flags.flagState("guardian_consent")).toBe("ON");
    expect(await flags.isEnabled("guardian_consent")).toBe(true);
    await flags.setFlag("guardian_consent", "OFF");
    expect(await flags.isEnabled("guardian_consent", { role: "ADMIN" })).toBe(false);
    await flags.setFlag("guardian_consent", "STAFF");
    expect(await flags.isEnabled("guardian_consent", { role: "MEMBER" })).toBe(false);
    expect(await flags.isEnabled("guardian_consent", null)).toBe(false);
    expect(await flags.isEnabled("guardian_consent", { role: "COACH" })).toBe(true);
  });
  it("fall back to how they shipped if a stored value is unreadable", async () => {
    await db.featureFlag.create({ data: { key: "web_vitals", state: "MAYBE" } });
    flags.forgetFlags();
    expect(await flags.flagState("web_vitals")).toBe("ON");
  });
});
