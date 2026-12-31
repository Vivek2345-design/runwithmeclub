"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { confirmPayment, startCheckout } from "@/app/payments-actions";
import { Spinner, Tick } from "./ui";

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

let checkout: Promise<boolean> | null = null;

/** Loads Razorpay's checkout script once. Calling it early makes the payment window open without a wait. */
export function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  checkout ??= new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => { s.remove(); checkout = null; resolve(false); };
    document.body.appendChild(s);
  });
  return checkout;
}

type Props = {
  purchase: { kind: "EVENT"; eventId: string } | { kind: "MEMBERSHIP"; plan: "MEMBER" | "ELITE" } | { kind: "ADDON"; token: string };
  label: string;
  className?: string;
  autoStart?: boolean;
  /** False once nothing is left to pay. The button stays just long enough to show its tick, then goes. */
  available?: boolean;
  /** Fetch Razorpay's script straight away, so the window opens without a wait. */
  preload?: boolean;
  /** The gateway has taken the money; confirmation may still be running. */
  onTaken?: () => void;
  /** The payment is confirmed. */
  onPaid?: () => void;
};

/** Starts a payment with PhonePe or Razorpay. Card and UPI details go to the gateway and never touch this site. */
export function PayButton({ purchase, label, className = "btn btn-primary w-full", autoStart = false, available = true, preload = false, onTaken, onPaid }: Props) {
  const router = useRouter();
  const [stage, setStage] = useState<"idle" | "opening" | "confirming" | "done" | "held">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (preload && available) void loadCheckout();
  }, [preload, available]);

  async function pay() {
    setStage("opening");
    setError("");
    const fail = (m: string) => { setError(m); setStage("idle"); };
    try {
      const order = await startCheckout(purchase);
      if ("error" in order) return fail(order.error);
      // PhonePe: leave for its payment page; it sends the payer back to /payments/return.
      if (order.gateway === "PHONEPE") return window.location.assign(order.redirectUrl);
      if (!(await loadCheckout())) return fail("Couldn't load the payment window. Check your connection and try again.");
      new window.Razorpay!({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: "INR",
        name: "RunWithMeClub",
        description: order.description,
        prefill: order.prefill,
        theme: { color: "#f2541b" },
        modal: { ondismiss: () => setStage((s) => (s === "opening" ? "idle" : s)) },
        handler: async (r: RazorpayResponse) => {
          setStage("confirming");
          onTaken?.();
          // The money has left by now, so if confirming fails the button stays locked rather than offer to pay again.
          const hold = (m: string) => { setError(m); setStage("held"); };
          try {
            const done = await confirmPayment({ orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature, token: purchase.kind === "ADDON" ? purchase.token : undefined });
            if ("error" in done) return hold(done.error);
            // Let the tick be seen before moving on.
            setStage("done");
            onPaid?.();
            // No router.refresh() here: confirmPayment has already cleared the cached pages, and refreshing
            // alongside the push stopped the confirmation page from opening at the top.
            setTimeout(() => startTransition(() => { router.push(done.redirectTo); setStage("idle"); }), 900);
          } catch {
            hold("Your payment is still being confirmed. We'll email you once it's done. Please don't pay again.");
          }
        },
      }).open();
    } catch {
      fail("Something went wrong. Please try again.");
    }
  }

  // Straight from the registration form: open the payment window without another click.
  const started = useRef(false);
  useEffect(() => {
    if (!autoStart) return;
    const t = setTimeout(() => {
      if (started.current) return;
      started.current = true;
      void pay();
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  const busy = stage !== "idle";
  if (!available && !busy) return null;
  return (
    <div>
      <button type="button" className={`${className}${stage === "done" ? " btn-done" : ""}`} onClick={pay} disabled={busy} aria-busy={stage === "opening" || stage === "confirming"}>
        {stage === "done" ? <><Tick />Payment received</> : stage === "held" ? "Payment not confirmed yet" : busy ? <><Spinner />{stage === "confirming" ? "Confirming payment…" : "Opening payment…"}</> : label}
      </button>
      <span role="status" className="sr-only">{stage === "done" ? "Payment received" : ""}</span>
      {error && <p role="alert" className="shake mt-2 text-xs font-medium text-bad">{error}</p>}
    </div>
  );
}
