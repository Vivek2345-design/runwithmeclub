"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { resolveError } from "@/lib/errors";
import { FLAGS, setFlag, type FlagKey } from "@/lib/flags";
import { discardJob, retryJob, runJobNow } from "@/lib/jobs";
import { requirePermission } from "@/lib/session";
import { handlers } from "@/lib/worker";

const state = z.enum(["OFF", "STAFF", "ON"]);

export async function saveFlag(key: string, formData: FormData) {
  const staff = await requirePermission("system");
  const next = state.safeParse(formData.get("state"));
  if (!next.success || !(key in FLAGS)) redirect("/admin/system?error=invalid");
  await setFlag(key as FlagKey, next.data);
  await audit(staff, "switch.changed", { type: "switch", id: key }, `${FLAGS[key as FlagKey].label}: ${{ ON: "on", STAFF: "staff only", OFF: "off" }[next.data]}`);
  revalidatePath("/", "layout");
  redirect("/admin/system?ok=saved");
}

export async function markResolved(id: string) {
  const staff = await requirePermission("system");
  await resolveError(id);
  await audit(staff, "error.resolved", { type: "error", id });
  revalidatePath("/admin/system");
}

export async function retryFailedJob(id: string) {
  const staff = await requirePermission("system");
  if ((await retryJob(id)).count) {
    await audit(staff, "job.retried", { type: "job", id });
    void runJobNow(id, handlers);
  }
  revalidatePath("/admin/system");
}

export async function discardFailedJob(id: string) {
  const staff = await requirePermission("system");
  if ((await discardJob(id)).count) await audit(staff, "job.discarded", { type: "job", id });
  revalidatePath("/admin/system");
}
