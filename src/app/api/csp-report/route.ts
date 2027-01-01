import { rateLimited } from "@/lib/auth";
import { clientIpFrom } from "@/lib/client-ip";
import { readCapped } from "@/lib/http";

const clean = (v: unknown) => String(v ?? "").replace(/[^\w:/.'-]/g, "").slice(0, 120);

// Browsers post here when the Content Security Policy blocks something. Only the rule and the blocked site are
// logged: page addresses can contain private links.
export async function POST(req: Request) {
  if (rateLimited(`csp:${clientIpFrom(req.headers)}`, 20, 60 * 1000)) return new Response(null, { status: 429 });
  const text = await readCapped(req, 10_000);
  if (text === null) return new Response(null, { status: 413 });
  try {
    const report = JSON.parse(text)?.["csp-report"] ?? {};
    let blocked = clean(report["blocked-uri"]);
    if (blocked.startsWith("http")) blocked = new URL(blocked).origin;
    console.warn(`[csp] ${clean(report["effective-directive"] ?? report["violated-directive"])} blocked ${blocked}`);
  } catch {
    return new Response(null, { status: 400 });
  }
  return new Response(null, { status: 204 });
}
