import { describe, expect, it } from "vitest";
import { clientIpFrom } from "./client-ip";

const from = (h: Record<string, string>) => clientIpFrom(new Headers(h));

describe("clientIpFrom", () => {
  it("uses Cloudflare's visitor address when the request came through Cloudflare", () => {
    expect(from({ "x-real-ip": "162.158.10.20", "cf-connecting-ip": "49.36.1.2" })).toBe("49.36.1.2");
    expect(from({ "x-real-ip": "2606:4700::6810:1", "cf-connecting-ip": "49.36.1.2" })).toBe("49.36.1.2");
    expect(from({ "x-real-ip": "::ffff:173.245.48.9", "cf-connecting-ip": "49.36.1.2" })).toBe("49.36.1.2");
  });
  it("ignores that header from anyone who reaches the server directly", () => {
    expect(from({ "x-real-ip": "49.36.9.9", "cf-connecting-ip": "1.1.1.1" })).toBe("49.36.9.9");
  });
  it("never trusts the visitor-written start of X-Forwarded-For", () => {
    expect(from({ "x-forwarded-for": "1.1.1.1, 49.36.9.9" })).toBe("49.36.9.9");
    expect(from({ "x-forwarded-for": "1.1.1.1", "x-real-ip": "49.36.9.9" })).toBe("49.36.9.9");
  });
  it("still answers when there is no address at all", () => {
    expect(from({})).toBe("unknown");
  });
});
