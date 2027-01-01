import { describe, expect, it } from "vitest";
import { openFormFee } from "./open-fee";

describe("the amount an open form collects", () => {
  const base = { openForm: true, registrationUrl: null, startsAt: new Date(Date.now() + 86400000), priceInr: 0, addonLabel: null, addonPriceInr: 0, addonRequired: false };
  const fee = (over: Partial<Parameters<typeof openFormFee>[0]>) => openFormFee({ ...base, ...over });

  it("collects a fee typed only in Fee, as a compulsory payment", () => {
    expect(fee({ priceInr: 300 })).toEqual({ priceInr: 300, addonLabel: "Registration fee", addonPriceInr: 300, addonRequired: true });
    expect(fee({ priceInr: 300, addonLabel: "Participation fee" })).toMatchObject({ addonLabel: "Participation fee", addonRequired: true });
  });
  it("shows the compulsory amount as the fee", () => {
    expect(fee({ addonPriceInr: 250, addonRequired: true })).toEqual({ priceInr: 250, addonLabel: "Registration fee", addonPriceInr: 250, addonRequired: true });
    expect(fee({ priceInr: 300, addonLabel: "Participation fee", addonPriceInr: 300, addonRequired: true })).toMatchObject({ priceInr: 300, addonPriceInr: 300 });
  });
  it("keeps a free entry with an optional extra", () => {
    expect(fee({ addonLabel: "Breakfast", addonPriceInr: 300 })).toEqual({ priceInr: 0, addonLabel: "Breakfast", addonPriceInr: 300, addonRequired: false });
    expect(fee({ addonRequired: true })).toMatchObject({ priceInr: 0, addonRequired: false });
  });
  it("refuses two amounts, one of which would never be collected", () => {
    expect(fee({ priceInr: 200, addonLabel: "Breakfast", addonPriceInr: 300 })).toBeNull();
    expect(fee({ priceInr: 350, addonLabel: "Participation fee", addonPriceInr: 300, addonRequired: true })).toBeNull();
  });
  it("leaves member, outside-link and past events as entered", () => {
    for (const over of [{ openForm: false }, { registrationUrl: "https://example.com" }, { startsAt: new Date(Date.now() - 1000) }]) {
      expect(fee({ ...over, priceInr: 200 })).toEqual({ priceInr: 200, addonLabel: null, addonPriceInr: 0, addonRequired: false });
    }
  });
});
