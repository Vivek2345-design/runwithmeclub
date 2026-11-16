import { describe, expect, it } from "vitest";
import { safeHttpUrl } from "./url";

describe("safeHttpUrl", () => {
  it("accepts normal http(s) links and keeps the query string", () => {
    expect(safeHttpUrl("https://forms.gle/abc123")).toBe("https://forms.gle/abc123");
    expect(safeHttpUrl("http://example.com/register?event=10k&ref=club")).toBe("http://example.com/register?event=10k&ref=club");
  });
  it("assumes https when the scheme is missing, and trims spaces", () => {
    expect(safeHttpUrl("  example.com/signup ")).toBe("https://example.com/signup");
  });
  it("rejects dangerous or unusable schemes", () => {
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>1</script>", "mailto:a@b.com", "ftp://example.com/x", "file:///etc/passwd"]) {
      expect(safeHttpUrl(bad)).toBeNull();
    }
  });
  it("rejects relative paths, bare words, embedded credentials and over-long input", () => {
    for (const bad of ["/events/x", "not a url", "localhost", "https://user:pass@example.com/", "", "   ", `https://example.com/${"a".repeat(500)}`]) {
      expect(safeHttpUrl(bad)).toBeNull();
    }
  });
});
