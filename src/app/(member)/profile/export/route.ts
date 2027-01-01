import { NextRequest, NextResponse } from "next/server";
import { exportAccount } from "@/lib/account-export";
import { rateLimited, verifyPassword } from "@/lib/auth";
import { env } from "@/lib/env";
import { readCapped } from "@/lib/http";
import { sameOrigin } from "@/lib/routes";
import { getUser } from "@/lib/session";

const back = (path: string) => NextResponse.redirect(`${env.appUrl}${path}`, 303);

/** The member's own data as a file. Asks for the password again, as the file holds everything about them. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req.headers)) return new NextResponse("Forbidden", { status: 403 });
  const user = await getUser();
  if (!user) return back("/login?next=/profile");
  const password = new URLSearchParams((await readCapped(req, 5_000)) ?? "").get("password") ?? "";
  if (rateLimited(`pw:${user.id}`, 6, 15 * 60 * 1000) || !verifyPassword(password, user.passwordHash) || rateLimited(`export:${user.id}`, 5, 60 * 60 * 1000)) return back("/profile?error=export_denied");
  const file = JSON.stringify(await exportAccount(user.id), null, 2);
  return new NextResponse(file, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="runwithmeclub-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
