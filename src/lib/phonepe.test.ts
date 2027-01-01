import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";
process.env.APP_URL = "https://runwithme.club";
process.env.RAZORPAY_KEY_ID = ""; // Razorpay wins whenever it has keys, so keep a local .env out of this
process.env.PHONEPE_CLIENT_ID = "cid";
process.env.PHONEPE_CLIENT_SECRET = "csecret";
process.env.PHONEPE_WEBHOOK_USERNAME = "hookuser";
process.env.PHONEPE_WEBHOOK_PASSWORD = "hookpass";

let db: typeof import("./db").db;
let pay: typeof import("./payments");
let ret: typeof import("../app/payments/return/route");
let hook: typeof import("../app/api/phonepe/webhook/route");

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  pay = await import("./payments");
  ret = await import("../app/payments/return/route");
  hook = await import("../app/api/phonepe/webhook/route");
});
afterAll(async () => db.$disconnect());

let state = "COMPLETED";
let paidAmount: number | null = null;
const sent: { url: string; body: string; auth: string }[] = [];
const amounts = new Map<string, number>();
let userId = "";

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  state = "COMPLETED";
  paidAmount = null;
  sent.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    const body = String(init?.body ?? "");
    sent.push({ url: u, body, auth: String((init?.headers as Record<string, string>)?.Authorization ?? "") });
    if (u.endsWith("/v1/oauth/token")) return Response.json({ access_token: "tok", expires_at: Math.floor(Date.now() / 1000) + 3600 });
    if (u.endsWith("/checkout/v2/pay")) {
      const j = JSON.parse(body);
      amounts.set(j.merchantOrderId, j.amount);
      return Response.json({ orderId: "OMO1", state: "PENDING", redirectUrl: "https://mercury-uat.phonepe.com/pay" });
    }
    const id = /order\/([^/]+)\/status/.exec(u)![1];
    return Response.json({ orderId: "OMO1", state, amount: paidAmount ?? amounts.get(id), paymentDetails: [{ transactionId: `T_${id}`, state }] });
  });
  await db.payment.deleteMany();
  await db.user.deleteMany();
  userId = (await db.user.create({ data: { email: "p@x.com", name: "Payer" } })).id;
});

const buy = async () => {
  const c = await pay.startPayment(userId, { kind: "MEMBERSHIP", plan: "MEMBER" });
  if ("error" in c || c.gateway !== "PHONEPE") throw new Error("expected a PhonePe checkout");
  return c;
};
const row = () => db.payment.findFirstOrThrow();
const goBack = async (orderId: string) => (await ret.GET(new Request(`https://x/payments/return?o=${orderId}`))).headers.get("location");

describe("PhonePe checkout", () => {
  it("creates an order in the test environment and sends the payer to PhonePe", async () => {
    const c = await buy();
    expect(c.redirectUrl).toBe("https://mercury-uat.phonepe.com/pay");
    expect(c.orderId).toMatch(/^rwmc_[A-Za-z0-9_-]{20,40}$/);
    expect(c.orderId.length).toBeLessThanOrEqual(63);
    const order = sent.find((s) => s.url.endsWith("/checkout/v2/pay"))!;
    expect(order.url).toContain("api-preprod.phonepe.com");
    expect(order.auth).toBe("O-Bearer tok");
    expect(JSON.parse(order.body)).toMatchObject({ amount: 49900, paymentFlow: { type: "PG_CHECKOUT", merchantUrls: { redirectUrl: `https://runwithme.club/payments/return?o=${c.orderId}` } } });
    expect(await row()).toMatchObject({ gateway: "PHONEPE", status: "CREATED" });
  });
});

describe("return from PhonePe", () => {
  it("delivers only when PhonePe says COMPLETED, once", async () => {
    const c = await buy();
    expect(await goBack(c.orderId)).toBe("https://runwithme.club/profile?ok=membership_paid");
    const first = (await db.user.findUniqueOrThrow({ where: { id: userId } })).membershipUntil;
    await goBack(c.orderId);
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).membershipUntil).toEqual(first);
    expect(await row()).toMatchObject({ status: "PAID", gatewayPaymentId: `T_${c.orderId}` });
  });
  it("waits while pending and reports failure, delivering nothing", async () => {
    const c = await buy();
    state = "PENDING";
    expect(await goBack(c.orderId)).toContain("error=payment_pending");
    state = "FAILED";
    expect(await goBack(c.orderId)).toContain("error=payment_failed");
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).plan).toBe("FREE");
  });
  it("refuses a wrong amount and unknown ids", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const c = await buy();
    paidAmount = 100;
    await goBack(c.orderId);
    expect((await row()).status).toBe("CREATED");
    expect(await goBack("rwmc_doesnotexist_doesnotexist")).toContain("/events?error=not_found");
  });
});

describe("PhonePe webhook", () => {
  const goodAuth = createHash("sha256").update("hookuser:hookpass").digest("hex");
  const send = (body: object, auth = goodAuth) => hook.POST(new Request("https://x/api/phonepe/webhook", { method: "POST", body: JSON.stringify(body), headers: { authorization: auth } }));

  it("never believes the message: it asks PhonePe before delivering", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const c = await buy();
    state = "PENDING";
    await send({ event: "checkout.order.completed", payload: { merchantOrderId: c.orderId, state: "COMPLETED" } }, "forged");
    expect((await row()).status).toBe("CREATED");
    state = "COMPLETED";
    await send({ event: "checkout.order.completed", payload: { merchantOrderId: c.orderId } });
    expect((await row()).status).toBe("PAID");
  });
  it("accepts refunds only with the right credentials and the full amount", async () => {
    const c = await buy();
    await goBack(c.orderId);
    const refund = (amount: number) => ({ event: "pg.refund.completed", payload: { originalMerchantOrderId: c.orderId, amount, state: "COMPLETED" } });
    expect((await send(refund(49900), "forged")).status).toBe(401);
    await send(refund(100));
    expect((await row()).status).toBe("PAID");
    await send(refund(49900));
    expect((await row()).status).toBe("REFUNDED");
  });
});
