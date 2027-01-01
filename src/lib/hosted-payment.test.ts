import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";
process.env.RAZORPAY_WEBHOOK_SECRET = "hook-secret"; // note: no API keys at all

let db: typeof import("./db").db;
let hook: typeof import("../app/api/razorpay/webhook/route");
let eventId = "";

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  hook = await import("../app/api/razorpay/webhook/route");
});
afterAll(async () => db.$disconnect());

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await db.payment.deleteMany();
  await db.event.deleteMany();
  eventId = (await db.event.create({ data: { slug: "t", title: "Trail", description: "d".repeat(10), location: "L", startsAt: new Date(Date.now() + 86400000), openForm: true, addonLabel: "Breakfast", addonPriceInr: 300, addonButtonId: "pl_abc123456" } })).id;
});

const runner = (email: string, phone = "+919800000001") =>
  db.eventEntry.create({ data: { eventId, token: `tok-${email}`, name: "R", email, phone, gender: "Other", emergencyName: "E", emergencyPhone: "9800000000", addon: true } });
const paidFlag = async (email: string) => (await db.eventEntry.findFirstOrThrow({ where: { email } })).addonPaid;
const send = (id: string, extra: object, event = "payment.captured") => {
  const raw = JSON.stringify({ event, payload: { payment: { entity: { id, order_id: `order_${id}`, amount: 30000, status: "captured", ...extra } } } });
  return hook.POST(new Request("https://x/api/razorpay/webhook", { method: "POST", body: raw, headers: { "x-razorpay-signature": createHmac("sha256", "hook-secret").update(raw).digest("hex") } }));
};

describe("Payment Button payments", () => {
  it("marks the runner paid by email, once, even though two events arrive", async () => {
    await runner("a@x.com");
    await Promise.all([send("pay_1", { email: "A@x.com" }), send("pay_1", { email: "a@x.com" }, "order.paid")]);
    await send("pay_1", { email: "a@x.com" });
    expect(await paidFlag("a@x.com")).toBe(true);
    expect(await db.payment.count()).toBe(1);
  });
  it("still matches money paid on the button after registration is closed", async () => {
    await db.event.update({ where: { id: eventId }, data: { status: "CLOSED" } });
    await runner("c@x.com");
    await send("pay_closed", { email: "c@x.com" });
    expect(await paidFlag("c@x.com")).toBe(true);
  });
  it("falls back to the mobile number, ignoring +91 formatting", async () => {
    await runner("b@x.com", "+919811122233");
    await send("pay_2", { email: "other@x.com", contact: "9811122233" });
    expect(await paidFlag("b@x.com")).toBe(true);
  });
  it("does not guess when two people share a mobile; staff are told", async () => {
    await runner("c@x.com", "+919822200000");
    await runner("d@x.com", "+919822200000");
    await send("pay_3", { contact: "+919822200000" });
    expect(await paidFlag("c@x.com")).toBe(false);
    expect((await db.payment.findFirstOrThrow()).note).toContain("Couldn't match");
  });
  it("flags a second payment and ignores unrelated amounts", async () => {
    await runner("e@x.com");
    await send("pay_4", { email: "e@x.com" });
    await send("pay_5", { email: "e@x.com" });
    expect((await db.payment.findUniqueOrThrow({ where: { gatewayPaymentId: "pay_5" } })).note).toContain("second payment");
    await send("pay_6", { email: "e@x.com", amount: 99900 });
    expect(await db.payment.count()).toBe(2);
  });
  it("rejects an unsigned message", async () => {
    await runner("f@x.com");
    const res = await hook.POST(new Request("https://x", { method: "POST", body: "{}", headers: { "x-razorpay-signature": "bad" } }));
    expect(res.status).toBe(400);
    expect(await paidFlag("f@x.com")).toBe(false);
  });
});
