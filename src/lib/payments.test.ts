import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";
process.env.RAZORPAY_KEY_ID = "rzp_test_key";
process.env.RAZORPAY_KEY_SECRET = "key-secret";
process.env.RAZORPAY_WEBHOOK_SECRET = "hook-secret";

let db: typeof import("./db").db;
let pay: typeof import("./payments");
let rzp: typeof import("./razorpay");
let hook: typeof import("../app/api/razorpay/webhook/route");

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  pay = await import("./payments");
  rzp = await import("./razorpay");
  hook = await import("../app/api/razorpay/webhook/route");
});
afterAll(async () => db.$disconnect());

const sign = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest("hex");
let userId = "";
let otherId = "";
let orders = 0;
let paymentStatus = "captured";
const amounts = new Map<string, number>();

beforeEach(async () => {
  vi.restoreAllMocks();
  paymentStatus = "captured";
  vi.spyOn(console, "log").mockImplementation(() => {});
  // Fake Razorpay: creates orders, and reports payment "pay_<orderId>" for each of them.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.endsWith("/orders")) {
      const id = `order_${++orders}`;
      amounts.set(id, JSON.parse(String((init as RequestInit).body)).amount);
      return Response.json({ id });
    }
    const m = /payments\/pay_(order_\d+)(\/capture)?$/.exec(u)!;
    if (m[2]) paymentStatus = "captured";
    return Response.json({ id: `pay_${m[1]}`, order_id: m[1], amount: amounts.get(m[1]), currency: "INR", status: paymentStatus });
  });
  await db.payment.deleteMany();
  await db.registration.deleteMany();
  await db.event.deleteMany();
  await db.user.deleteMany();
  userId = (await db.user.create({ data: { email: "p@x.com", name: "Payer" } })).id;
  otherId = (await db.user.create({ data: { email: "o@x.com", name: "Other" } })).id;
});

const newEvent = (over: Record<string, unknown> = {}) =>
  db.event.create({ data: { slug: `e${Math.random().toString(36).slice(2, 8)}`, title: "10K", description: "d".repeat(10), location: "Park", startsAt: new Date(Date.now() + 86400000), priceInr: 400, ...over } });
const registration = (eventId: string) => db.registration.findUnique({ where: { eventId_userId: { eventId, userId } } });
const start = async (eventId: string) => {
  const r = await pay.startPayment(userId, { kind: "EVENT", eventId });
  if ("error" in r) throw new Error(r.error);
  return r;
};
const confirm = (orderId: string, who = userId) => pay.confirmCheckout(who, orderId, `pay_${orderId}`, sign(`${orderId}|pay_${orderId}`, "key-secret"));

describe("startPayment", () => {
  it("takes the price from the database, in paise", async () => {
    const e = await newEvent();
    const c = await start(e.id);
    expect(c).toMatchObject({ amount: 40000, keyId: "rzp_test_key" });
    expect((await db.payment.findFirstOrThrow()).status).toBe("CREATED");
    expect(await registration(e.id)).toBeNull(); // nothing delivered before payment
  });
  it("refuses free, past, draft, external-link and full events", async () => {
    const full = await newEvent({ capacity: 1 });
    await db.registration.create({ data: { eventId: full.id, userId: otherId } });
    for (const e of [await newEvent({ priceInr: 0 }), await newEvent({ startsAt: new Date(0) }), await newEvent({ status: "DRAFT" }), await newEvent({ registrationUrl: "https://forms.gle/x" }), full]) {
      expect(await pay.startPayment(userId, { kind: "EVENT", eventId: e.id })).toHaveProperty("error");
    }
    expect(await db.payment.count()).toBe(0);
  });
});

describe("confirmCheckout", () => {
  it("registers the member after a genuine payment, exactly once", async () => {
    const e = await newEvent();
    const c = await start(e.id);
    expect((await confirm(c.orderId)).result).toBe("paid");
    expect((await confirm(c.orderId)).result).toBe("already");
    expect((await registration(e.id))?.status).toBe("GOING");
    expect(await pay.hasPaidForEvent(userId, e.id)).toBe(true);
  });
  it("rejects a forged signature and someone else's order", async () => {
    const e = await newEvent();
    const c = await start(e.id);
    expect((await pay.confirmCheckout(userId, c.orderId, `pay_${c.orderId}`, "forged")).result).toBe("bad_signature");
    expect((await confirm(c.orderId, otherId)).result).toBe("unknown_order");
    expect(await registration(e.id)).toBeNull();
  });
  it("captures an authorized payment, and waits if it isn't captured", async () => {
    const c = await start((await newEvent()).id);
    paymentStatus = "created";
    expect((await confirm(c.orderId)).result).toBe("pending");
    paymentStatus = "authorized";
    expect((await confirm(c.orderId)).result).toBe("paid");
  });
  it("flags a refund when the event filled up between ordering and paying", async () => {
    const e = await newEvent({ capacity: 1 });
    const c = await start(e.id);
    await db.registration.create({ data: { eventId: e.id, userId: otherId } });
    expect((await confirm(c.orderId)).result).toBe("needs_refund");
    expect((await db.payment.findFirstOrThrow()).note).toContain("filled up");
    expect(await pay.hasPaidForEvent(userId, e.id)).toBe(false);
  });
});

describe("membership", () => {
  const buy = async (plan: "MEMBER" | "ELITE") => {
    const c = await pay.startPayment(userId, { kind: "MEMBERSHIP", plan });
    if ("error" in c) throw new Error(c.error);
    await confirm(c.orderId);
    return db.user.findUniqueOrThrow({ where: { id: userId } });
  };
  it("activates one month and adds another on renewal", async () => {
    const first = await buy("MEMBER");
    expect(first.plan).toBe("MEMBER");
    const second = await buy("MEMBER");
    expect(second.membershipUntil!.getTime()).toBe(pay.addMonth(first.membershipUntil!).getTime());
  });
  it("won't sell a lower plan while a higher one is active", async () => {
    await buy("ELITE");
    expect(await pay.startPayment(userId, { kind: "MEMBERSHIP", plan: "MEMBER" })).toHaveProperty("error");
  });
  it("clamps month ends", () => {
    expect(pay.addMonth(new Date("2027-01-31T10:00:00Z")).toISOString().slice(0, 10)).toBe("2027-02-28");
    expect(pay.addMonth(new Date("2026-12-15T10:00:00Z")).toISOString().slice(0, 10)).toBe("2027-01-15");
  });
});

describe("webhook", () => {
  const send = (body: object, secret = "hook-secret") => {
    const raw = JSON.stringify(body);
    return hook.POST(new Request("http://x/api/razorpay/webhook", { method: "POST", body: raw, headers: { "x-razorpay-signature": sign(raw, secret) } }));
  };
  const captured = (orderId: string, amount = 40000) => ({ event: "payment.captured", payload: { payment: { entity: { id: `pay_${orderId}`, order_id: orderId, amount, status: "captured" } } } });

  it("leaves alone a payment the site did not start", async () => {
    expect((await send(captured("order_made_elsewhere"))).status).toBe(200);
    expect(await db.payment.count()).toBe(0);
  });
  it("delivers when the member never came back, and ignores repeats", async () => {
    const e = await newEvent();
    const c = await start(e.id);
    expect((await send(captured(c.orderId))).status).toBe(200);
    expect((await send(captured(c.orderId))).status).toBe(200);
    expect((await registration(e.id))?.status).toBe("GOING");
    expect(await db.payment.count({ where: { status: "PAID" } })).toBe(1);
  });
  it("rejects a bad signature and a wrong amount", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const e = await newEvent();
    const c = await start(e.id);
    expect((await send(captured(c.orderId), "not-the-secret")).status).toBe(400);
    await send(captured(c.orderId, 100));
    expect(await registration(e.id)).toBeNull();
  });
  it("records failures and full refunds", async () => {
    const c = await start((await newEvent()).id);
    await send({ event: "payment.failed", payload: { payment: { entity: { id: "pay_x", order_id: c.orderId, amount: 40000, status: "failed" } } } });
    expect((await db.payment.findFirstOrThrow()).status).toBe("FAILED");
    await send(captured(c.orderId)); // a retry on the same order can still succeed
    await send({ event: "refund.processed", payload: { refund: { entity: { payment_id: `pay_${c.orderId}`, amount: 100 } } } });
    expect((await db.payment.findFirstOrThrow()).status).toBe("PAID");
    await send({ event: "refund.processed", payload: { refund: { entity: { payment_id: `pay_${c.orderId}`, amount: 40000 } } } });
    expect((await db.payment.findFirstOrThrow()).status).toBe("REFUNDED");
  });
});

describe("gateway", () => {
  it("is Razorpay even when PhonePe keys are present too", async () => {
    const { env } = await import("./env");
    vi.stubEnv("PHONEPE_CLIENT_ID", "cid");
    vi.stubEnv("PHONEPE_CLIENT_SECRET", "csecret");
    expect(env.paymentGateway).toBe("RAZORPAY");
    vi.unstubAllEnvs();
  });
});

describe("signatures", () => {
  it("never match when empty", () => {
    expect(rzp.verifyCheckoutSignature("a", "b", "")).toBe(false);
    expect(rzp.verifyWebhookSignature("{}", "")).toBe(false);
  });
});
