import "server-only";
import { writeAudit } from "@/lib/admin/audit";
import { AdminError } from "@/lib/admin/errors";
import { actorLabel, type AdminUser } from "@/lib/auth/types";
import { formatRomanianDate } from "@/lib/formatting/dates";
import { getPool, withTransaction } from "@/lib/db/pool";

/**
 * Historical backfill: searches a source's archive (sitemaps, paginated
 * listing pages, GDELT's recent window) for articles from a period. Jobs
 * advance a few steps in every synchronization; found articles are queued
 * with low priority, analysed, grouped and reviewed like new ones.
 */

export const BACKFILL_KINDS = ["sitemap", "listing", "gdelt"] as const;
export const EARLIEST_BACKFILL_DATE = "2000-01-01";

const actor = (admin: AdminUser) => ({ userId: admin.userId, label: actorLabel(admin) });

export interface BackfillRequest {
  sourceIds: string[] | "all";
  fromDate: string;
  toDate: string;
  maxSteps: number;
}

export function validateBackfill(req: BackfillRequest, today: string): void {
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!date.test(req.fromDate)) throw new AdminError("Alegeți data de început.", "fromDate");
  if (!date.test(req.toDate)) throw new AdminError("Alegeți data de sfârșit.", "toDate");
  if (req.fromDate < EARLIEST_BACKFILL_DATE) throw new AdminError("Data de început nu poate fi înainte de 2000.", "fromDate");
  if (req.toDate > today) throw new AdminError("Data de sfârșit nu poate fi în viitor.", "toDate");
  if (req.fromDate > req.toDate) throw new AdminError("Data de început trebuie să fie înaintea datei de sfârșit.", "fromDate");
  if (!Number.isInteger(req.maxSteps) || req.maxSteps < 1 || req.maxSteps > 20000) throw new AdminError("Între 1 și 20000 de pași.", "maxSteps");
}

/**
 * Creates one job per eligible, enabled source. Skips sources that already
 * have an active job, and sources whose archive was already searched in full
 * from this start date (a completed job): the days since then come from
 * regular monitoring, so searching the whole archive again would only repeat work.
 */
export async function createBackfillJobs(
  admin: AdminUser,
  req: BackfillRequest,
  today: string,
): Promise<{ created: number; skipped: number; done: number }> {
  validateBackfill(req, today);
  return withTransaction(async (db) => {
    const { rows: coverage } = await db.query<{ coverage_start: string | null }>(
      "select coverage_start::text as coverage_start from femicid.dataset_settings limit 1",
    );
    const coverageStart = coverage[0]?.coverage_start ?? null;
    if (coverageStart && req.fromDate < coverageStart) {
      throw new AdminError(`Data de început nu poate fi înainte de începutul perioadei acoperite (${formatRomanianDate(coverageStart)}).`, "fromDate");
    }
    const { rows: sources } = await db.query<{ id: string; name: string; active: boolean; done: boolean }>(
      `select s.id, s.name,
              exists (select 1 from femicid.backfill_jobs j where j.source_id = s.id and j.status in ('queued', 'running')) as active,
              exists (select 1 from femicid.backfill_jobs j where j.source_id = s.id and j.status = 'completed' and j.from_date <= $3::date) as done
         from femicid.news_sources s
        where s.enabled and s.kind = any($1::text[]) and ($2::uuid[] is null or s.id = any($2::uuid[]))
        order by s.name`,
      [[...BACKFILL_KINDS], req.sourceIds === "all" ? null : req.sourceIds, req.fromDate],
    );
    if (!sources.length) {
      throw new AdminError("Nu există surse active care permit căutarea în arhivă (sitemap, pagini de listă sau GDELT).");
    }
    let created = 0;
    let skipped = 0;
    let done = 0;
    for (const s of sources) {
      if (s.active) {
        skipped++;
        continue;
      }
      if (s.done) {
        done++;
        continue;
      }
      const { rows } = await db.query<{ id: string }>(
        `insert into femicid.backfill_jobs (source_id, from_date, to_date, max_steps, created_by) values ($1, $2, $3, $4, $5) returning id`,
        [s.id, req.fromDate, req.toDate, req.maxSteps, admin.userId],
      );
      await writeAudit(db, actor(admin), {
        action: "backfill.created",
        entityType: "ingestion",
        entityId: rows[0].id,
        details: { source: s.name, fromDate: req.fromDate, toDate: req.toDate, maxSteps: req.maxSteps },
      });
      created++;
    }
    return { created, skipped, done };
  });
}

export async function cancelBackfillJob(admin: AdminUser, id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AdminError("Căutarea nu există.");
  await withTransaction(async (db) => {
    const { rows } = await db.query<{ id: string }>(
      "update femicid.backfill_jobs set status = 'cancelled', finished_at = now() where id = $1 and status in ('queued', 'running') returning id",
      [id],
    );
    if (!rows[0]) throw new AdminError("Căutarea s-a încheiat deja.");
    await writeAudit(db, actor(admin), { action: "backfill.cancelled", entityType: "ingestion", entityId: id, details: {} });
  });
}

export interface BackfillJobItem {
  id: string;
  sourceName: string;
  sourceKind: string;
  fromDate: string;
  toDate: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  steps: number;
  maxSteps: number;
  pendingSitemaps: number | null;
  itemsSeen: number;
  candidatesCreated: number;
  /** Candidates from this job still waiting to be fetched and analysed. */
  queued: number;
  lastError: string | null;
  lastStepAt: Date | null;
  createdAt: Date;
  finishedAt: Date | null;
}

export async function listBackfillJobs(limit = 100): Promise<BackfillJobItem[]> {
  const { rows } = await getPool().query<{
    id: string;
    source_name: string;
    source_kind: string;
    from_date: string;
    to_date: string;
    status: BackfillJobItem["status"];
    steps: number;
    max_steps: number;
    cursor: { pending?: unknown };
    items_seen: number;
    candidates_created: number;
    queued: string;
    last_error: string | null;
    last_step_at: Date | null;
    created_at: Date;
    finished_at: Date | null;
  }>(
    `select j.id, s.name as source_name, s.kind as source_kind, j.from_date::text as from_date, j.to_date::text as to_date, j.status,
            j.steps, j.max_steps, j.cursor, j.items_seen, j.candidates_created, j.last_error, j.last_step_at, j.created_at, j.finished_at,
            (select count(*) from femicid.candidate_articles c where c.backfill_job_id = j.id and c.status = 'queued') as queued
       from femicid.backfill_jobs j join femicid.news_sources s on s.id = j.source_id
      order by case when j.status in ('queued', 'running') then 0 else 1 end, j.created_at desc
      limit $1`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    sourceName: r.source_name,
    sourceKind: r.source_kind,
    fromDate: r.from_date,
    toDate: r.to_date,
    status: r.status,
    steps: r.steps,
    maxSteps: r.max_steps,
    pendingSitemaps: Array.isArray(r.cursor?.pending) ? r.cursor.pending.length : null,
    itemsSeen: r.items_seen,
    candidatesCreated: r.candidates_created,
    queued: Number(r.queued),
    lastError: r.last_error,
    lastStepAt: r.last_step_at,
    createdAt: r.created_at,
    finishedAt: r.finished_at,
  }));
}

/** Enabled sources that support backfill and have no active job. */
/** Sources a new search from the coverage start would cover (see createBackfillJobs for what is skipped). */
export async function backfillEligibleCount(): Promise<number> {
  const { rows } = await getPool().query<{ n: string }>(
    `select count(*) as n from femicid.news_sources s
      where s.enabled and s.kind = any($1::text[])
        and not exists (select 1 from femicid.backfill_jobs j where j.source_id = s.id and j.status in ('queued', 'running'))
        and not exists (select 1 from femicid.backfill_jobs j where j.source_id = s.id and j.status = 'completed'
                          and j.from_date <= coalesce((select coverage_start from femicid.dataset_settings limit 1), '2000-01-01'::date))`,
    [[...BACKFILL_KINDS]],
  );
  return Number(rows[0].n);
}
