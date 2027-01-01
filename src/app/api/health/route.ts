import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// For uptime monitors and Railway's health check. Exposes nothing beyond up/down.
export async function GET() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Touch a real table, not just the connection, so a database with missing migrations reports as down.
    // A database that does not answer within 3 seconds counts as down too.
    await Promise.race([db.user.findFirst({ select: { id: true } }), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), 3000); })]);
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[health] database check failed", e instanceof Error ? e.message.split("\n")[0] : e);
    return NextResponse.json({ status: "error" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  } finally {
    clearTimeout(timer);
  }
}
