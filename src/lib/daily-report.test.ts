import { beforeAll, describe, expect, it } from "vitest";
import { setupTestSchema } from "@/test/pg";

let report: typeof import("./daily-report");
let db: typeof import("./db").db;

beforeAll(async () => {
  await setupTestSchema();
  report = await import("./daily-report");
  db = (await import("./db")).db;
  await db.event.updateMany({ data: { status: "DRAFT" } });
  const e = await db.event.create({
    data: { slug: "r", title: "Report Run", description: "d", location: "l", status: "PUBLISHED", openForm: true, addonLabel: "Participation fee", addonPriceInr: 300, addonRequired: true, startsAt: new Date("2027-01-02T01:05:00Z") },
  });
  const entry = (name: string, addonPaid: boolean, createdAt: string) => ({ eventId: e.id, token: name, name, email: `${name}@x.com`, phone: "9800000000", gender: "Male", emergencyName: "", emergencyPhone: "", addon: true, addonPaid, createdAt: new Date(createdAt) });
  await db.eventEntry.createMany({
    data: [
      entry("earlier", true, "2026-12-28T10:00:00Z"),
      // 18:45 UTC on the 28th is already 00:15 on the 29th in India
      entry("justAfterMidnight", true, "2026-12-28T18:45:00Z"),
      entry("unpaid", false, "2026-12-29T05:00:00Z"),
      entry("nextDay", true, "2026-12-29T19:00:00Z"),
    ],
  });
});

describe("daily registration report", () => {
  it("counts by the Indian calendar day", async () => {
    const r = (await report.buildReport("2026-12-29"))!;
    expect(r.body).toContain("Registered: 2");
    expect(r.body).toContain("2 paid, ₹600");
    expect(r.body).toContain("- justAfterMidnight (paid)");
    expect(r.body).not.toContain("unpaid");
    expect(r.body).not.toContain("nextDay");
  });
  it("still reports an event whose registration has been closed", async () => {
    await db.event.update({ where: { slug: "r" }, data: { status: "CLOSED" } });
    expect((await report.buildReport("2026-12-29"))!.body).toContain("Registered: 2");
    await db.event.update({ where: { slug: "r" }, data: { status: "PUBLISHED" } });
  });
  it("has nothing to say once the events are over", async () => {
    expect(await report.buildReport("2027-01-03")).toBeNull();
  });
  it("tries again when the email fails, and sends a quiet day only once", async () => {
    // No email key in tests, so sending fails and the day stays unclaimed.
    expect(await report.runDailyReport(new Date("2026-12-29T18:31:00Z"))).toBe("failed");
    expect(await db.reportLog.count()).toBe(0);
    expect(await report.runDailyReport(new Date("2027-01-04T18:31:00Z"))).toBe("nothing");
    expect(await report.runDailyReport(new Date("2027-01-04T18:32:00Z"))).toBe("done");
  });
});
