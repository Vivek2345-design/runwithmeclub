"use client";

import { useEffect, useRef } from "react";
import { parseIstInput } from "@/lib/format";
import { FEE_CONFLICT, openFormFee } from "@/lib/open-fee";

/** Holds the event form back while it has two amounts in it, so the refusal doesn't wipe what was typed. */
export function FeeCheck() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = mark.current?.closest("form");
    const fee = form?.elements.namedItem("priceInr");
    if (!form || !(fee instanceof HTMLInputElement)) return;
    const check = () => {
      const f = new FormData(form);
      const text = (name: string) => String(f.get(name) ?? "").trim() || null;
      const amounts = openFormFee({
        openForm: f.get("openForm") === "on", registrationUrl: text("registrationUrl"), startsAt: parseIstInput(text("startsAt") ?? "") ?? new Date(0),
        priceInr: Number(f.get("priceInr")), addonLabel: text("addonLabel"), addonPriceInr: Number(f.get("addonPriceInr")), addonRequired: f.get("addonRequired") === "on",
      });
      fee.setCustomValidity(amounts ? "" : FEE_CONFLICT);
    };
    check();
    form.addEventListener("input", check);
    form.addEventListener("change", check);
    return () => { form.removeEventListener("input", check); form.removeEventListener("change", check); };
  }, []);
  return <span ref={mark} hidden />;
}
