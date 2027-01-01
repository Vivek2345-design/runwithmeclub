import { NextRequest } from "next/server";
import { rateLimited } from "@/lib/auth";
import { clientIpFrom } from "@/lib/client-ip";
import { isEnabled, flagState } from "@/lib/flags";
import { readCapped } from "@/lib/http";
import { sameOrigin } from "@/lib/routes";
import { getUser } from "@/lib/session";
import { recordVital, vitalSchema } from "@/lib/vitals";

const done = () => new Response(null, { status: 204 });

/** One page-speed timing from a visitor's browser. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req.headers)) return new Response("Forbidden", { status: 403 });
  if (rateLimited(`vitals:${clientIpFrom(req.headers)}`, 120, 10 * 60 * 1000)) return done();
  const text = await readCapped(req, 1_000);
  let parsed;
  try {
    parsed = vitalSchema.safeParse(JSON.parse(text ?? ""));
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (!parsed.success) return new Response("Bad request", { status: 400 });
  // Who is visiting matters only while the switch is set to staff only.
  if (await isEnabled("web_vitals", (await flagState("web_vitals")) === "STAFF" ? await getUser() : null)) await recordVital(parsed.data);
  return done();
}
