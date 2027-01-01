// Minimal PhonePe Payment Gateway client (Standard Checkout v2, redirect flow). Amounts are in paise.
// Docs: developer.phonepe.com -> Payment Gateway -> Website integration -> Standard Checkout
import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "./env";
import { request } from "./http";

const SANDBOX = "https://api-preprod.phonepe.com/apis/pg-sandbox";

function urls() {
  return env.phonepe.production
    ? { token: "https://api.phonepe.com/apis/identity-manager/v1/oauth/token", pg: "https://api.phonepe.com/apis/pg" }
    : { token: `${SANDBOX}/v1/oauth/token`, pg: SANDBOX };
}

let cached: { token: string; expiresAt: number; key: string } | null = null;

async function accessToken(): Promise<string> {
  const c = env.phonepe;
  const key = `${c.production}:${c.clientId}`;
  if (cached && cached.key === key && cached.expiresAt - Date.now() > 60_000) return cached.token;
  const res = await request(urls().token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.clientId, client_version: c.clientVersion, client_secret: c.clientSecret, grant_type: "client_credentials" }),
  }, 2);
  if (!res.ok) throw new Error(`PhonePe authorisation failed (${res.status})`);
  const j = (await res.json()) as { access_token: string; expires_at?: number };
  cached = { token: j.access_token, expiresAt: (j.expires_at ?? 0) * 1000, key };
  return j.access_token;
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await request(`${urls().pg}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Authorization: `O-Bearer ${await accessToken()}` },
    body: body ? JSON.stringify(body) : undefined,
  }, body ? 0 : 2);
  if (!res.ok) throw new Error(`PhonePe ${path} failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/** Returns the PhonePe page to send the payer to. */
export function createPhonepePayment(merchantOrderId: string, amountPaise: number, redirectUrl: string) {
  return call<{ orderId: string; redirectUrl: string }>("/checkout/v2/pay", {
    merchantOrderId,
    amount: amountPaise,
    expireAfter: 1800,
    paymentFlow: { type: "PG_CHECKOUT", merchantUrls: { redirectUrl } },
  });
}

export type PhonepeStatus = {
  orderId: string;
  state: "PENDING" | "FAILED" | "COMPLETED";
  amount: number | string;
  paymentDetails?: { transactionId: string; state: string }[];
};

/** The source of truth for whether money was received. */
export const phonepeStatus = (merchantOrderId: string) => call<PhonepeStatus>(`/checkout/v2/order/${encodeURIComponent(merchantOrderId)}/status?details=false`);

/** PhonePe's Basic webhook auth: the Authorization header carries SHA256("username:password"). */
export function verifyPhonepeAuth(header: string): boolean {
  const { webhookUsername: u, webhookPassword: p } = env.phonepe;
  if (!u || !p) return false;
  const a = Buffer.from(createHash("sha256").update(`${u}:${p}`).digest("hex"));
  const b = Buffer.from(header.replace(/^SHA256\s*/i, "").replace(/[()]/g, "").trim().toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}
