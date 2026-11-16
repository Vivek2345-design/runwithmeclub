/** Returns a normalised http(s) URL, or null. Rejects javascript:, data:, mailto:, relative paths and anything unparseable. */
export function safeHttpUrl(input: string): string | null {
  const s = input.trim();
  if (!s || s.length > 500) return null;
  // Be forgiving about "example.com/form": assume https when no scheme was typed.
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".") || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}
