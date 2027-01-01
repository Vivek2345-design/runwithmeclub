import { describe, expect, it } from "vitest";
import { icsText } from "./format";

describe("icsText", () => {
  it("escapes the characters calendar files treat specially", () => {
    expect(icsText("Run; then breakfast, at 7\\8\nBring water")).toBe("Run\\; then breakfast\\, at 7\\\\8\\nBring water");
  });
});
