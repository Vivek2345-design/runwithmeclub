"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { confirmPayment, startCheckout } from "@/app/payments-actions";

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => { s.remove(); resolve(false); };
    document.body.appendChild(s);
  });
}

/** Opens Razorpay's secure checkout window. Card and UPI details go to Razorpay and never touch this site. */
export function PayButton({ purchase, label, className = "btn btn-primary w-full" }: { purchase: { kind: "EVENT"; eventId: string } | { kind: "MEMBERSHIP"; plan: "MEMBER" | "ELITE" } | { kind: "ADDON"; token: string }; label: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pay() {
    setBusy(true);
    setError("");
    const fail = (m: string) => { setError(m); setBusy(false); };
    try {
      if (!(await loadCheckout())) return fail("Couldn't load the payment window. Check your connection and try again.");
      const order = await startCheckout(purchase);
      if ("error" in order) return fail(order.error);
      new window.Razorpay!({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: "INR",
        name: "RunWithMeClub",
        description: order.description,
        prefill: order.prefill,
        theme: { color: "#f2541b" },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (r: RazorpayResponse) => {
          const done = await confirmPayment({ orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature, token: purchase.kind === "ADDON" ? purchase.token : undefined });
          if ("error" in done) return fail(done.error);
          router.push(done.redirectTo);
          router.refresh();
          setBusy(false);
        },
      }).open();
    } catch {
      fail("Something went wrong. Please try again.");
    }
  }

  return (
    <div>
      <button type="button" className={className} onClick={pay} disabled={busy} aria-busy={busy}>{busy ? "Please wait…" : label}</button>
      {error && <p role="alert" className="mt-2 text-xs font-medium text-bad">{error}</p>}
    </div>
  );
}
