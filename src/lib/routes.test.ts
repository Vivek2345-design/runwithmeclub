import { describe, expect, it } from "vitest";
import { routeLabel, sameOrigin } from "./routes";

describe("page names in reports", () => {
  it("never keeps a private link or an id", () => {
    expect(routeLabel("/reset-password/Xy3_abc123")).toBe("/reset-password/[token]");
    expect(routeLabel("/guardian/abc?x=1")).toBe("/guardian/[token]");
    expect(routeLabel("/events/city-10k/registered/s3cr3tT0ken")).toBe("/events/[slug]/registered/[token]");
    expect(routeLabel("/events/city-10k/?ref=mail")).toBe("/events/[slug]");
    expect(routeLabel("/admin/events/new")).toBe("/admin/events/new");
    expect(routeLabel("/admin/members/cmabcdefgh0000")).toBe("/admin/members/[id]");
    expect(routeLabel("/app/(member)/(gated)/dashboard")).toBe("/app/dashboard");
    expect(routeLabel("/something/cm5x8k2p90000abcd1234")).toBe("/something/[id]");
    expect(routeLabel("/")).toBe("/");
  });
  it("accepts reports only from the site's own pages", () => {
    const h = (entries: Record<string, string>) => new Headers(entries);
    expect(sameOrigin(h({ origin: "https://runwithme.club", host: "runwithme.club" }))).toBe(true);
    expect(sameOrigin(h({ origin: "https://runwithme.club", host: "internal:8080", "x-forwarded-host": "runwithme.club" }))).toBe(true);
    expect(sameOrigin(h({ origin: "https://evil.example", host: "runwithme.club" }))).toBe(false);
    expect(sameOrigin(h({ host: "runwithme.club" }))).toBe(false);
    expect(sameOrigin(h({ origin: "null", host: "runwithme.club" }))).toBe(false);
  });
});
