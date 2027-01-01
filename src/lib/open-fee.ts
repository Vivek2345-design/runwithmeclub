// What an open registration collects. No server imports: the admin's event form checks the same rule before sending.

export const FEE_CONFLICT = "Open registration collects one amount. Set Fee (₹) to 0 and enter the amount once under Registration form. Tick Payment is compulsory if everyone must pay it.";

type FeeSetup = { openForm: boolean; registrationUrl: string | null; startsAt: Date; priceInr: number; addonLabel: string | null; addonPriceInr: number; addonRequired: boolean };
export type FeeFields = Pick<FeeSetup, "priceInr" | "addonLabel" | "addonPriceInr" | "addonRequired">;

/**
 * The open form takes money through its "fee or paid add-on" fields only, with Razorpay. This carries a fee typed in
 * "Fee" over to them, so no advertised fee goes uncollected and what is shown is what is charged. Null when a fee and
 * a separate amount were both entered: the form collects one, so the other would silently be lost.
 */
export function openFormFee(e: FeeSetup, now = new Date()): FeeFields | null {
  const asEntered = { priceInr: e.priceInr, addonLabel: e.addonLabel, addonPriceInr: e.addonPriceInr, addonRequired: e.addonRequired };
  // Member and outside-link events don't use the form, and a past event takes no money: leave them alone.
  if (!e.openForm || e.registrationUrl || e.startsAt <= now) return asEntered;
  const label = e.addonLabel || "Registration fee";
  if (e.addonPriceInr === 0) {
    return e.priceInr > 0
      ? { priceInr: e.priceInr, addonLabel: label, addonPriceInr: e.priceInr, addonRequired: true }
      : { ...asEntered, addonRequired: false }; // a compulsory payment of nothing would leave everyone waiting
  }
  if (e.priceInr > 0 && !(e.addonRequired && e.priceInr === e.addonPriceInr)) return null;
  return e.addonRequired ? { priceInr: e.addonPriceInr, addonLabel: label, addonPriceInr: e.addonPriceInr, addonRequired: true } : asEntered;
}
