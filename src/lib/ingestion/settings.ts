import "server-only";
import type { Queryable } from "@/lib/db/pool";

export interface IngestionSettings {
  scheduleEnabled: boolean;
  aiMonthlyBudgetUsd: number;
  aiMaxCallsPerRun: number;
  maxFetchesPerRun: number;
  minHostIntervalSeconds: number;
  /** Which discovered links are analysed: "strict" (killing + woman) or "broad" (any killing). */
  discoveryFilter: "strict" | "broad";
  maxBackfillStepsPerRun: number;
  updatedAt: Date;
}

export async function readIngestionSettings(db: Queryable): Promise<IngestionSettings> {
  const { rows } = await db.query<{
    schedule_enabled: boolean;
    ai_monthly_budget_usd: string;
    ai_max_calls_per_run: number;
    max_fetches_per_run: number;
    min_host_interval_seconds: number;
    discovery_filter: "strict" | "broad";
    max_backfill_steps_per_run: number;
    updated_at: Date;
  }>("select * from femicid.ingestion_settings");
  const r = rows[0];
  return {
    scheduleEnabled: r.schedule_enabled,
    aiMonthlyBudgetUsd: Number(r.ai_monthly_budget_usd),
    aiMaxCallsPerRun: r.ai_max_calls_per_run,
    maxFetchesPerRun: r.max_fetches_per_run,
    minHostIntervalSeconds: r.min_host_interval_seconds,
    discoveryFilter: r.discovery_filter,
    maxBackfillStepsPerRun: r.max_backfill_steps_per_run,
    updatedAt: r.updated_at,
  };
}

/** Estimated AI spend in the current calendar month (Europe/Bucharest). */
export async function aiSpendThisMonth(db: Queryable): Promise<{ usd: number; calls: number }> {
  const { rows } = await db.query<{ usd: string; calls: string }>(
    `select coalesce(sum(estimated_cost_usd), 0) as usd, count(*) as calls
       from femicid.ai_usage
      where occurred_at >= (date_trunc('month', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest')`,
  );
  return { usd: Number(rows[0].usd), calls: Number(rows[0].calls) };
}
