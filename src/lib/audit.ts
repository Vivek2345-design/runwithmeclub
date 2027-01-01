// The record of what staff did. Write ids and field names, not members' names or addresses: the record outlives
// their accounts.
import { db } from "./db";

export type Actor = { id: string; name: string; role: string };

export async function audit(actor: Actor, action: string, target?: { type: string; id?: string | null }, summary?: string) {
  try {
    await db.auditLog.create({
      data: { actorId: actor.id, actorName: actor.name, actorRole: actor.role, action, targetType: target?.type ?? null, targetId: target?.id ?? null, summary: summary?.slice(0, 300) ?? null },
    });
  } catch (e) {
    // The action has already happened; failing here must not report it as failed.
    console.error(JSON.stringify({ level: "error", event: "audit_write_failed", action, message: e instanceof Error ? e.message.split("\n")[0] : String(e) }));
  }
}

/** Audit rows older than two years are removed. */
export async function pruneAudit(now = new Date()) {
  await db.auditLog.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 730 * 86400000) } } });
}
