import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";
process.env.RAZORPAY_KEY_ID = "rzp_test_key";
process.env.RAZORPAY_KEY_SECRET = "key-secret";

let db: typeof import("./db").db;
let en: typeof import("./entries");
let pay: typeof import("./payments");
let draft: Awaited<ReturnType<typeof import("./db").db.event.findUnique>>;
let series: typeof draft;

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  en = await import("./entries");
  pay = await import("./payments");
  draft = await db.event.findUnique({ where: { id: "evt_pagdandi_2026" } });
  series = await db.event.findUnique({ where: { id: "evt_trail_s2e1" } });
});
afterAll(async () => db.$disconnect());

let eventId = "";
const person = (email = "a@x.com") => ({ name: "Asha Rao", email, phone: "+919876543210", gender: "Female" as const, emergencyName: "Ravi Rao", emergencyPhone: "9876500000", addon: true, waiverAccepted: true });

async function newEvent(over: Record<string, unknown> = {}) {
  await db.payment.deleteMany();
  await db.event.deleteMany();
  eventId = (await db.event.create({ data: { slug: "trail", title: "Trail", description: "d".repeat(10), location: "L", startsAt: new Date(Date.now() + 10 * 86400000), openForm: true, addonLabel: "Breakfast", addonPriceInr: 300, waiver: "I am fit.", ...over } })).id;
}
beforeEach(() => newEvent());

describe("the Pagdandi draft added by the migration", () => {
  it("is a draft on Sunday 27 December 2026 with the free form, ₹300 breakfast and close date", () => {
    expect(draft).toMatchObject({ status: "DRAFT", openForm: true, priceInr: 0, addonPriceInr: 300, capacity: null });
    expect(draft!.startsAt.toISOString()).toBe("2026-12-27T00:30:00.000Z");
    expect(draft!.registrationClosesAt!.toISOString()).toBe("2026-12-21T18:29:59.000Z");
    expect(draft!.description).toContain("पगडंडी");
    expect(draft!.waiver).toContain("physically fit");
    expect(draft!.addonButtonId).toBe("pl_UAlkrjqTvacHf1");
    expect(draft!.addonPaymentLink).toBeNull();
  });
});

describe("the trail series draft added by the migration", () => {
  it("is a ₹300 draft on 2 January 2027 asking date of birth and Male/Female", async () => {
    expect(series).toMatchObject({ status: "DRAFT", openForm: true, askDob: true, askEmergency: false, binaryGender: true, addonRequired: true, addonPriceInr: 300, priceInr: 300 });
    expect(series!.startsAt.toISOString()).toBe("2027-01-02T01:05:00.000Z");
  });
});

describe("entrySchema", () => {
  it("requires every listed detail and tidies phone numbers", () => {
    expect(en.entrySchema.safeParse({}).success).toBe(false);
    const ok = en.entrySchema.parse({ ...person(" A@X.com "), phone: "+91 98765 43210" });
    expect(ok).toMatchObject({ email: "a@x.com", phone: "+919876543210" });
    expect(en.entrySchema.safeParse({ ...person(), gender: "x" }).success).toBe(false);
    expect(en.entrySchema.safeParse({ ...person(), emergencyPhone: "12" }).success).toBe(false);
  });
});

describe("registerEntry", () => {
  it("registers without an account, once per email", async () => {
    expect((await en.registerEntry(eventId, person())).result).toBe("ok");
    expect((await en.registerEntry(eventId, person())).result).toBe("duplicate");
    expect(await db.eventEntry.count()).toBe(1);
  });
  it("needs the waiver", async () => {
    expect((await en.registerEntry(eventId, { ...person(), waiverAccepted: false })).result).toBe("waiver");
  });
  it("closes after the close date, for drafts, once registration is closed and when the form is off", async () => {
    for (const over of [{ registrationClosesAt: new Date(Date.now() - 1000) }, { status: "DRAFT" }, { status: "CLOSED" }, { openForm: false }]) {
      await newEvent(over);
      expect((await en.registerEntry(eventId, person())).result).toBe("closed");
    }
  });
  it("never goes over the slots, even when people register at the same moment", async () => {
    await newEvent({ capacity: 2 });
    const results = await Promise.all([1, 2, 3, 4].map((i) => en.registerEntry(eventId, person(`p${i}@x.com`))));
    expect(results.filter((r) => r.result === "ok")).toHaveLength(2);
    expect(results.filter((r) => r.result === "full")).toHaveLength(2);
  });
});

describe("breakfast payment", () => {
  it("marks it paid only after a genuine payment of the right amount", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).endsWith("/orders") ? Response.json({ id: "order_a" }) : Response.json({ id: "pay_a", order_id: "order_a", amount: 30000, status: "captured" }));
    const r = await en.registerEntry(eventId, person());
    if (r.result !== "ok") throw new Error(r.result);
    expect(await pay.startAddonPayment(r.token)).toMatchObject({ amount: 30000 });
    const sig = createHmac("sha256", "key-secret").update("order_a|pay_a").digest("hex");
    expect((await pay.confirmAddonCheckout("x".repeat(32), "order_a", "pay_a", sig)).result).toBe("unknown_order");
    expect((await pay.confirmAddonCheckout(r.token, "order_a", "pay_a", "forged")).result).toBe("bad_signature");
    expect((await db.eventEntry.findFirstOrThrow()).addonPaid).toBe(false);
    expect((await pay.confirmAddonCheckout(r.token, "order_a", "pay_a", sig)).result).toBe("paid");
    expect((await db.eventEntry.findFirstOrThrow()).addonPaid).toBe(true);
    expect(await pay.startAddonPayment(r.token)).toHaveProperty("error");
  });
});

describe("events with a compulsory fee and date of birth", () => {
  const options = { askDob: true, askEmergency: false, binaryGender: true };
  const form = { name: "Asha Rao", email: "t@x.com", phone: "9876543210", gender: "Female", dateOfBirth: "1990-04-02" };

  it("asks only what the event needs", () => {
    expect(en.entrySchemaFor(options).safeParse(form).success).toBe(true);
    expect(en.entrySchemaFor(options).safeParse({ ...form, gender: "Other" }).success).toBe(false);
    for (const dateOfBirth of [undefined, "", "2999-01-01", "1990-02-31"]) expect(en.entrySchemaFor(options).safeParse({ ...form, dateOfBirth }).success).toBe(false);
  });
  it("stores the date of birth and always includes the fee", async () => {
    await newEvent({ askDob: true, askEmergency: false, binaryGender: true, addonRequired: true, waiver: null });
    const data = en.entrySchemaFor(options).parse(form);
    expect((await en.registerEntry(eventId, { ...data, addon: false, waiverAccepted: false })).result).toBe("ok");
    const row = await db.eventEntry.findFirstOrThrow();
    expect(row.addon).toBe(true);
    expect(row.addonPaid).toBe(false);
    expect(row.dateOfBirth?.toISOString().slice(0, 10)).toBe("1990-04-02");
  });
});

describe("minimum age", () => {
  it("is counted on the day of the event and needs a date of birth", async () => {
    await newEvent({ startsAt: new Date("2027-01-02T01:05:00Z"), minAge: 16, askDob: true, askEmergency: false, waiver: null });
    const data = en.entrySchemaFor({ askDob: true, askEmergency: false, binaryGender: false }).parse({ name: "Asha Rao", email: "a@x.com", phone: "9876543210", gender: "Female", dateOfBirth: "2011-01-03" });
    const extra = { addon: false, waiverAccepted: false };
    // turns 16 the day after the event
    expect((await en.registerEntry(eventId, { ...data, ...extra })).result).toBe("underage");
    expect((await en.registerEntry(eventId, { ...data, dateOfBirth: "", ...extra })).result).toBe("underage");
    // turns 16 on the day
    expect((await en.registerEntry(eventId, { ...data, dateOfBirth: "2011-01-02", ...extra })).result).toBe("ok");
  });
});

describe("unpaid attempts at a paid event", () => {
  it("do not block trying again or take up a slot", async () => {
    await newEvent({ addonRequired: true, capacity: 1, waiver: null });
    expect((await en.registerEntry(eventId, person())).result).toBe("ok");
    expect((await en.registerEntry(eventId, person())).result).toBe("ok");
    expect(await db.eventEntry.count()).toBe(1);
    await db.eventEntry.updateMany({ data: { addonPaid: true } });
    expect((await en.registerEntry(eventId, person())).result).toBe("duplicate");
  });
});

describe("someone else using a registered email address", () => {
  const stranger = { ...person(), name: "Not Asha", phone: "+919000000001" };

  it("cannot change an unpaid registration or get its private link", async () => {
    await newEvent({ addonRequired: true, waiver: null });
    const mine = await en.registerEntry(eventId, person());
    if (mine.result !== "ok") throw new Error(mine.result);
    const theirs = await en.registerEntry(eventId, stranger);
    expect(theirs).toEqual({ result: "duplicate", id: mine.id });
    expect(await db.eventEntry.findFirstOrThrow()).toMatchObject({ name: "Asha Rao", phone: "+919876543210", token: mine.token });
  });

  it("cannot take over a cancelled registration that was paid for, even with the right number", async () => {
    await newEvent({ addonRequired: true, waiver: null });
    const mine = await en.registerEntry(eventId, person());
    if (mine.result !== "ok") throw new Error(mine.result);
    await db.eventEntry.updateMany({ data: { addonPaid: true, status: "CANCELLED" } });
    for (const attempt of [stranger, person()]) expect((await en.registerEntry(eventId, attempt)).result).toBe("duplicate");
    expect(await db.eventEntry.findFirstOrThrow()).toMatchObject({ status: "CANCELLED", token: mine.token });
    // The owner, holding the private link, can put it back.
    expect(await en.rejoinEntry(mine.token)).toMatchObject({ result: "ok", slug: "trail" });
    expect(await db.eventEntry.findFirstOrThrow()).toMatchObject({ status: "CONFIRMED", addonPaid: true });
  });

  it("cannot rejoin once the slots are gone", async () => {
    await newEvent({ capacity: 1 });
    const first = await en.registerEntry(eventId, person());
    if (first.result !== "ok") throw new Error(first.result);
    await db.eventEntry.updateMany({ data: { status: "CANCELLED" } });
    expect((await en.registerEntry(eventId, person("b@x.com"))).result).toBe("ok");
    expect(await en.rejoinEntry(first.token)).toMatchObject({ result: "full" });
    expect(await en.rejoinEntry("no-such-token")).toBeNull();
  });
});
