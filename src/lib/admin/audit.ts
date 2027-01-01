import "server-only";
import type { Queryable } from "@/lib/db/pool";

export type AuditEntityType = "case" | "article" | "administrator" | "settings" | "source" | "candidate" | "ingestion" | "message";

export interface AuditEntry {
  action: string;
  entityType: AuditEntityType;
  entityId?: string | null;
  caseId?: string | null;
  details?: Record<string, unknown>;
}

export interface AuditActor {
  userId: string | null;
  label: string;
}

/**
 * Appends an entry to femicid.audit_logs. Call it inside the same
 * transaction as the change it records, so either both happen or neither.
 */
export async function writeAudit(db: Queryable, actor: AuditActor, entry: AuditEntry): Promise<void> {
  await db.query(
    `insert into femicid.audit_logs (actor_id, actor_label, action, entity_type, entity_id, case_id, details)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      actor.userId,
      actor.label.slice(0, 500),
      entry.action,
      entry.entityType,
      entry.entityId ?? null,
      entry.caseId ?? null,
      JSON.stringify(entry.details ?? {}),
    ],
  );
}
