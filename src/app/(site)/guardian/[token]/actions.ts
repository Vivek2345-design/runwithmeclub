"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { rateLimited } from "@/lib/auth";
import { clientIpFrom } from "@/lib/client-ip";
import { grantConsent, refuseConsent } from "@/lib/guardian";

const limited = async () => rateLimited(`guardian:${clientIpFrom(await headers())}`, 20, 60 * 60 * 1000);

export async function giveConsent(token: string, formData: FormData) {
  const page = `/guardian/${encodeURIComponent(token)}`;
  if (await limited()) redirect(`${page}?error=too_many`);
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  if (name.length < 2 || formData.get("agree") !== "on") redirect(`${page}?error=invalid`);
  redirect((await grantConsent(token, name)) ? "/guardian/done?result=granted" : page);
}

export async function refuse(token: string) {
  const page = `/guardian/${encodeURIComponent(token)}`;
  if (await limited()) redirect(`${page}?error=too_many`);
  redirect((await refuseConsent(token)) ? "/guardian/done?result=refused" : page);
}
