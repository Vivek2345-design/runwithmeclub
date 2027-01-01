// Minimal Razorpay REST client (no SDK). Amounts are always in paise (₹1 = 100).
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";
import { request } from "./http";

const API = "https://api.razorpay.com/v1";

export type RazorpayPayment = { id: string; order_id: string; amount: number; currency: string; status: string };

async function call<T>(path: string, init?: { method: "POST"; body: unknown }): Promise<T> {
  const res = await request(`${API}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: init ? JSON.stringify(init.body) : undefined,
  }, init ? 0 : 2); // reading is safe to repeat; creating or capturing is not
  if (!res.ok) throw new Error(`Razorpay ${path} failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export function createOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  return call<{ id: string }>("/orders", { method: "POST", body: { amount: amountPaise, currency: "INR", receipt, notes } });
}

export const fetchPayment = (id: string) => call<RazorpayPayment>(`/payments/${encodeURIComponent(id)}`);

export const capturePayment = (id: string, amountPaise: number) =>
  call<RazorpayPayment>(`/payments/${encodeURIComponent(id)}/capture`, { method: "POST", body: { amount: amountPaise, currency: "INR" } });

function matches(payload: string, secret: string, signature: string): boolean {
  if (!secret || !signature) return false;
  const a = Buffer.from(createHmac("sha256", secret).update(payload).digest("hex"));
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Proves the success message from the checkout window really came from Razorpay. */
export const verifyCheckoutSignature = (orderId: string, paymentId: string, signature: string) =>
  matches(`${orderId}|${paymentId}`, env.razorpayKeySecret, signature);

/** Proves a webhook call came from Razorpay. Must be given the raw request body. */
export const verifyWebhookSignature = (rawBody: string, signature: string) => matches(rawBody, env.razorpayWebhookSecret, signature);
