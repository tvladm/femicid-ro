import "server-only";
import { getPool } from "@/lib/db/pool";

export interface AuditRecord {
  id: string;
  occurredAt: Date;
  actorLabel: string;
  action: string;
  entityType: string;
  entityId: string | null;
  caseId: string | null;
  details: Record<string, unknown>;
}

export const AUDIT_PAGE_SIZE = 50;

export async function listAudit({
  caseId = null,
  page = 1,
  pageSize = AUDIT_PAGE_SIZE,
}: { caseId?: string | null; page?: number; pageSize?: number }): Promise<{ entries: AuditRecord[]; total: number }> {
  const { rows } = await getPool().query<{
    id: string;
    occurred_at: Date;
    actor_label: string;
    action: string;
    entity_type: string;
    entity_id: string | null;
    case_id: string | null;
    details: Record<string, unknown>;
    total: string;
  }>(
    `select id, occurred_at, actor_label, action, entity_type, entity_id, case_id, details, count(*) over () as total
       from femicid.audit_logs
      where ($1::uuid is null or case_id = $1)
      order by occurred_at desc, id desc
      limit $2 offset $3`,
    [caseId, pageSize, (page - 1) * pageSize],
  );
  return {
    total: Number(rows[0]?.total ?? 0),
    entries: rows.map((r) => ({
      id: String(r.id),
      occurredAt: r.occurred_at,
      actorLabel: r.actor_label,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      caseId: r.case_id,
      details: r.details,
    })),
  };
}
