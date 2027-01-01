import { NextRequest } from "next/server";
import { z } from "zod";
import { rateLimited } from "@/lib/auth";
import { clientIpFrom } from "@/lib/client-ip";
import { recordError } from "@/lib/errors";
import { flagState, isEnabled } from "@/lib/flags";
import { readCapped } from "@/lib/http";
import { sameOrigin } from "@/lib/routes";
import { getUser } from "@/lib/session";

const report = z.object({ message: z.string().min(1).max(500), path: z.string().startsWith("/").max(300) });
const done = () => new Response(null, { status: 204 });

/** An error met by a visitor's browser. Anyone can send one, so it is limited, cleaned and never emailed on. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req.headers)) return new Response("Forbidden", { status: 403 });
  if (rateLimited(`errors:${clientIpFrom(req.headers)}`, 10, 10 * 60 * 1000)) return done();
  const text = await readCapped(req, 2_000);
  let parsed;
  try {
    parsed = report.safeParse(JSON.parse(text ?? ""));
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (!parsed.success) return new Response("Bad request", { status: 400 });
  if (await isEnabled("browser_errors", (await flagState("browser_errors")) === "STAFF" ? await getUser() : null)) {
    await recordError({ source: "browser", message: parsed.data.message, route: parsed.data.path });
  }
  return done();
}
