import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, hashRecoveryCode, matchTotp, newRecoveryCodes, newTotpSecret, otpauthUri, stepAt, totpAt } from "./totp";

const RFC_SECRET = Buffer.from("12345678901234567890");

describe("one-time codes", () => {
  it("matches the published test values of RFC 6238", () => {
    for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"]] as const) {
      expect(totpAt(RFC_SECRET, stepAt(seconds * 1000))).toBe(code);
    }
  });
  it("encodes secrets so that an authenticator app can read them", () => {
    expect(base32Encode(RFC_SECRET)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq").equals(RFC_SECRET)).toBe(true);
    const secret = newTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
    expect(() => base32Decode("01")).toThrow();
    expect(otpauthUri(secret, "a b@x.com", "Run Club")).toBe(`otpauth://totp/Run%20Club:a%20b%40x.com?secret=${secret}&issuer=Run%20Club`);
  });
  it("allows a clock half a minute out, and no more", () => {
    const secret = base32Encode(RFC_SECRET);
    const now = 1_700_000_000_000;
    const step = stepAt(now);
    for (const offset of [-1, 0, 1]) expect(matchTotp(secret, totpAt(RFC_SECRET, step + offset), null, now)).toBe(step + offset);
    for (const offset of [-2, 2]) expect(matchTotp(secret, totpAt(RFC_SECRET, step + offset), null, now)).toBeNull();
    expect(matchTotp(secret, "12345", null, now)).toBeNull();
    expect(matchTotp(secret, ` ${totpAt(RFC_SECRET, step)} `, null, now)).toBe(step);
  });
  it("refuses a code that has been used already", () => {
    const secret = base32Encode(RFC_SECRET);
    const now = 1_700_000_000_000;
    const code = totpAt(RFC_SECRET, stepAt(now));
    expect(matchTotp(secret, code, stepAt(now), now)).toBeNull();
    expect(matchTotp(secret, code, stepAt(now) - 1, now)).toBe(stepAt(now));
  });
});

describe("recovery codes", () => {
  it("are eight different codes that can be typed in any case, with or without the dash", () => {
    const codes = newRecoveryCodes();
    expect(new Set(codes).size).toBe(8);
    for (const c of codes) expect(c).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
    expect(hashRecoveryCode(codes[0].toUpperCase().replace("-", " "))).toBe(hashRecoveryCode(codes[0]));
    expect(hashRecoveryCode(codes[1])).not.toBe(hashRecoveryCode(codes[0]));
  });
});
