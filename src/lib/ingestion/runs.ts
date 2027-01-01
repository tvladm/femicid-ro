import "server-only";
import { getPool, withTransaction } from "@/lib/db/pool";

/**
 * One run at a time. The row of an active run in femicid.ingestion_runs is
 * also its lock, and the lock expires: a run stopped by the hosting platform
 * never closes its row. A session lock (pg_advisory_lock) would not do here:
 * behind Supabase's pooler in transaction mode each query may use another
 * database session, so it could let two runs in, or never be released.
 */

export type RunTrigger = "schedule" | "manual" | "import";

/** Held only while a run starts, so two cannot start at the same moment. */
const START_KEY = 4_120_261_222;

/** Longest time one synchronization works (FEMICID_SYNC_MAX_SECONDS). */
export function maxRunMs(): number {
  const seconds = Number(process.env.FEMICID_SYNC_MAX_SECONDS ?? 240);
  return (Number.isFinite(seconds) && seconds >= 10 ? Math.min(seconds, 900) : 240) * 1000;
}

/** Starts a run and returns its id, or null while another one is active. */
export async function startRun(trigger: RunTrigger, triggeredBy: string | null): Promise<string | null> {
  return withTransaction(async (db) => {
    await db.query("select pg_advisory_xact_lock($1)", [START_KEY]);
    // The work ends at maxRunMs; two more minutes for the request it is in and the final notes.
    const { rowCount: active } = await db.query(
      "select 1 from femicid.ingestion_runs where status = 'running' and started_at > now() - make_interval(secs => $1) limit 1",
      [maxRunMs() / 1000 + 120],
    );
    if (active) return null;
    await db.query("update femicid.ingestion_runs set status = 'failed', finished_at = now() where status = 'running'");
    const { rows } = await db.query<{ id: string }>(
      "insert into femicid.ingestion_runs (trigger, triggered_by) values ($1, $2) returning id",
      [trigger, triggeredBy],
    );
    return rows[0].id;
  });
}

/** Closes a run that ended with an unexpected error, so the next one can start at once. */
export async function closeRun(runId: string): Promise<void> {
  await getPool()
    .query("update femicid.ingestion_runs set status = 'failed', finished_at = now() where id = $1 and status = 'running'", [runId])
    .catch(() => {});
}
