import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { qrMatrix, qrPath } from "./qr";

// These pictures were decoded with macOS's own QR reader when they were recorded, for every version from 1 to 10.
const digest = (text: string) => createHash("sha256").update(qrMatrix(text).map((row) => row.map(Number).join("")).join("\n")).digest("hex").slice(0, 16);

describe("QR codes", () => {
  it("draws the same, readable picture as when it was checked", () => {
    expect(qrMatrix("HELLO")).toHaveLength(21);
    expect(digest("HELLO")).toBe("c346c75add569873");
    expect(qrMatrix("k".repeat(20))).toHaveLength(25);
    expect(digest("k".repeat(20))).toBe("3d65d2b5b9de088f");
    const link = "otpauth://totp/RunWithMeClub:someone%40example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=RunWithMeClub";
    expect(qrMatrix(link)).toHaveLength(45);
    expect(digest(link)).toBe("36d5205d9e379e79");
    expect(qrMatrix("j".repeat(213))).toHaveLength(57);
    expect(digest("j".repeat(213))).toBe("7616f7ad6c3e3f13");
  });
  it("refuses text that does not fit and leaves the white margin", () => {
    expect(() => qrMatrix("x".repeat(214))).toThrow();
    const { path, size } = qrPath("HELLO");
    expect(size).toBe(29);
    expect(path.startsWith("M4 4h1v1h-1z")).toBe(true);
  });
});
