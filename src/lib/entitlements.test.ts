import { describe, expect, it } from "vitest";
import { FEATURES, activePlan, hasFeature } from "./entitlements";

const later = new Date(Date.now() + 86400000);
const earlier = new Date(Date.now() - 86400000);
const features = (plan: string, membershipUntil: Date | null = later) => FEATURES.filter((f) => hasFeature({ plan, membershipUntil }, f));

describe("what a plan unlocks", () => {
  it("unlocks nothing paid on the free plan or an unknown one", () => {
    expect(features("FREE")).toEqual([]);
    expect(features("GOLD")).toEqual([]);
  });
  it("keeps paying members at least as well off as the new Plus plan", () => {
    for (const f of features("PLUS")) expect(features("MEMBER")).toContain(f);
    expect(features("MEMBER")).toContain("clubRuns");
    expect(features("PLUS")).not.toContain("clubRuns");
    expect(features("ELITE")).toEqual([...FEATURES]);
  });
  it("ends when the membership runs out, and not for plans with no end date", () => {
    expect(features("ELITE", earlier)).toEqual([]);
    expect(activePlan({ plan: "MEMBER", membershipUntil: earlier })).toBe("FREE");
    expect(activePlan({ plan: "MEMBER", membershipUntil: null })).toBe("MEMBER");
  });
});
