"use client";

import { useEffect, useRef } from "react";

/** Razorpay's hosted Payment Button. Their script draws the button inside the form it is placed in. */
export function RazorpayButton({ buttonId }: { buttonId: string }) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const el = form.current;
    if (!el) return;
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/payment-button.js";
    s.async = true;
    s.setAttribute("data-payment_button_id", buttonId);
    el.appendChild(s);
    return () => el.replaceChildren();
  }, [buttonId]);
  return <form ref={form} className="flex min-h-12 justify-center" />;
}
