import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import { rateLimited } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { readCapped } from "@/lib/http";
import { enqueue, runJobNow } from "@/lib/jobs";
import { STRAVA_JOB, stravaHandlers } from "@/lib/strava-events";

// Subscription handshake: Strava calls this once when the subscription is created.
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === env.webhookVerifyToken) {
    return NextResponse.json({ "hub.challenge": p.get("hub.challenge") });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

const id = z.number().int().positive();
const event = z.object({
  object_type: z.enum(["activity", "athlete"]),
  object_id: id,
  aspect_type: z.enum(["create", "update", "delete"]),
  owner_id: id.max(2_147_483_647),
  updates: z.record(z.string(), z.unknown()).optional(),
});

// Strava events are unsigned, so only the ids in them are used, and everything is confirmed with Strava using the
// athlete's own token. The event is queued before answering, so it is not lost; the work happens afterwards.
export async function POST(req: NextRequest) {
  const text = await readCapped(req, 10_000);
  if (text === null) return new NextResponse("Too large", { status: 413 });
  let parsed;
  try {
    parsed = event.safeParse(JSON.parse(text));
  } catch {
    return new NextResponse("Bad request", { status: 400 });
  }
  if (!parsed.success) return new NextResponse("Bad request", { status: 400 });
  const ev = parsed.data;
  // Each message can cost a call to Strava, whose allowance is shared by the whole club.
  if (!rateLimited(`strava-hook:${ev.owner_id}`, 30, 15 * 60 * 1000) && (await db.user.count({ where: { stravaId: ev.owner_id } }))) {
    const job = await enqueue(STRAVA_JOB, ev);
    if (job) after(() => runJobNow(job, stravaHandlers));
  }
  return new NextResponse("OK", { status: 200 });
}
