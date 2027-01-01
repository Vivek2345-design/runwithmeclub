// A page's address with anything personal or secret replaced, for error and speed reports.
const PATTERNS: [RegExp, string][] = [
  [/^\/admin\/events\/(?!new$)[^/]+$/, "/admin/events/[id]"],
  [/^\/admin\/members\/[^/]+$/, "/admin/members/[id]"],
  [/^\/events\/[^/]+\/registered\/[^/]+$/, "/events/[slug]/registered/[token]"],
  [/^\/events\/[^/]+$/, "/events/[slug]"],
  [/^\/activities\/(?!new$)[^/]+$/, "/activities/[id]"],
  [/^\/challenges\/[^/]+$/, "/challenges/[id]"],
  [/^\/news\/[^/]+$/, "/news/[id]"],
  [/^\/reset-password\/.+$/, "/reset-password/[token]"],
  [/^\/guardian\/.+$/, "/guardian/[token]"],
];

export function routeLabel(path: string): string {
  const plain = path.split(/[?#]/)[0].replace(/\/\([^)]*\)/g, "").slice(0, 200).replace(/(.)\/$/, "$1") || "/";
  const known = PATTERNS.find(([pattern]) => pattern.test(plain));
  if (known) return known[1];
  // Anything else that looks like an id or a secret.
  return plain.split("/").map((part) => (/^(?=.*\d)[A-Za-z0-9_-]{16,}$/.test(part) ? "[id]" : part)).join("/").slice(0, 100);
}

/** True for a request sent by one of our own pages, for the endpoints browsers report to. */
export function sameOrigin(headers: { get(name: string): string | null }): boolean {
  const origin = headers.get("origin");
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  try {
    return Boolean(origin) && new URL(origin!).host === host;
  } catch {
    return false;
  }
}
