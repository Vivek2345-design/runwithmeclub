import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupTestSchema } from "../test/pg";

let db: typeof import("./db").db;
let vitals: typeof import("./vitals");

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  vitals = await import("./vitals");
});
afterAll(async () => db.$disconnect());

describe("page speed from real visits", () => {
  it("reports the figure three visits in four are within, per device, without ids in page names", async () => {
    for (const value of [1000, 2000, 3000, 4000]) await vitals.recordVital({ metric: "LCP", value, path: "/events/city-10k", device: "mobile" });
    await vitals.recordVital({ metric: "LCP", value: 500, path: "/", device: "desktop" });
    await db.webVital.create({ data: { metric: "LCP", value: 99000, route: "/", device: "desktop", createdAt: new Date(Date.now() - 40 * 86400000) } });
    expect(await vitals.vitalsSummary()).toEqual([
      { metric: "LCP", device: "desktop", p75: 500, samples: 1 },
      { metric: "LCP", device: "mobile", p75: 3250, samples: 4 },
    ]);
    expect((await vitals.slowestPages()).map((p) => p.route)).toEqual(["/events/[slug]", "/"]);
    await vitals.pruneVitals();
    expect(await db.webVital.count()).toBe(5);
  });
  it("accepts only the measures it knows, within reason", () => {
    const ok = { metric: "CLS", value: 0.02, path: "/", device: "mobile" };
    expect(vitals.vitalSchema.safeParse(ok).success).toBe(true);
    for (const bad of [{ ...ok, metric: "XYZ" }, { ...ok, value: -1 }, { ...ok, value: 1e9 }, { ...ok, path: "https://evil" }, { ...ok, device: "fridge" }]) expect(vitals.vitalSchema.safeParse(bad).success).toBe(false);
  });
});
