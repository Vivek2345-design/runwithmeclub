import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./csp";

const directive = (policy: string, name: string) => policy.split("; ").find((d) => d.startsWith(`${name} `) || d === name) ?? "";

describe("content security policy", () => {
  it("runs only our scripts, those carrying this response's nonce, and Razorpay's", () => {
    const policy = contentSecurityPolicy("abc123");
    const scripts = directive(policy, "script-src");
    expect(scripts).toBe("script-src 'self' 'nonce-abc123' https://razorpay.com https://*.razorpay.com");
    expect(scripts).not.toMatch(/unsafe-inline|unsafe-eval|\*\s|https:($|\s)/);
  });

  it("blocks framing, plugins and a changed base address, and upgrades plain http", () => {
    const policy = contentSecurityPolicy("n");
    for (const d of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "upgrade-insecure-requests"]) expect(policy).toContain(d);
  });

  it("allows eval only in development", () => {
    expect(contentSecurityPolicy("n", { dev: true })).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy("n", { dev: true })).not.toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy("n")).not.toContain("'unsafe-eval'");
  });
});
