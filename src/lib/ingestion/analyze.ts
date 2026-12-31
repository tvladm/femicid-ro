import "server-only";
import type { Queryable } from "@/lib/db/pool";
import {
  analyzeWithAnthropic,
  compareWithAnthropic,
  getAiProvider,
  getAnthropicConfig,
  promptLength,
  SAME_INCIDENT_MAX_TOKENS,
  SAME_INCIDENT_PROMPT,
  sameIncidentPrompt,
  type IncidentSummary,
} from "./anthropic";
import { budgetDecision, estimateCost, priceFor, worstCaseCost } from "./costs";
import { METHODOLOGY_VERSION, readExtraction, sanitizeExtraction, withCounty, type Extraction, type SourceMaterial } from "./extraction";
import { heuristicExtraction } from "./heuristic";
import { aiSpendThisMonth, type IngestionSettings } from "./settings";

/**
 * Chooses the analyser for one article and runs it:
 * - an identical article (same content hash and methodology) that was
 *   already analysed by the preferred method is reused, so unchanged
 *   content is never sent to the LLM twice;
 * - the LLM is used for every article when configured and the budget
 *   allows it; past the per-run call limit the article is "deferred" to the
 *   next run, so it still gets the AI analysis;
 * - when the monthly budget is spent or the API fails, a scheduled run
 *   pauses the analysis ("deferred"; the articles wait in the queue) instead
 *   of leaving rule-based results for an editor to sort, since the AI's
 *   decision is final; a manual import still falls back to the rules;
 * - the free rule-based analyser is used when the LLM is not configured,
 *   and when it declines or answers invalid output.
 */

export interface AnalysisContext {
  db: Queryable;
  runId: string | null;
  settings: IngestionSettings;
  today: string;
  aiCalls: number;
  aiCostUsd: number;
  log: (level: "info" | "warn" | "error", message: string) => void;
  /** Manual import: fall back to the rules instead of waiting for the AI. */
  manual?: boolean;
  /** Set when the AI cannot be used for the rest of the run (budget spent, API failing). */
  aiPaused?: string | null;
}

export interface AnalysisResult {
  extraction: Extraction;
  method: "heuristic" | "anthropic";
  model: string | null;
  notes: string | null;
}

/**
 * Articles to (re)send to the AI: those only the rules sorted, and those the
 * AI analysed under an older methodology, except where the AI declined or
 * answered invalid output twice (so a declined article is not paid for again
 * and again). Used by the bulk re-send and by every run (see pipeline).
 */
export const AI_REANALYSIS_WHERE = `status in ('pending_review', 'likely_irrelevant')
  and (extraction_method is distinct from 'anthropic' or methodology_version is distinct from '${METHODOLOGY_VERSION}')
  and id not in (select candidate_id from femicid.ai_usage
                  where candidate_id is not null and outcome in ('refused', 'invalid_output')
                  group by candidate_id having count(*) >= 2)`;

export const AI_RUN_LIMIT_REASON = "S-a atins limita de apeluri AI pe rulare.";

export function aiConfigured(settings: IngestionSettings): boolean {
  return getAiProvider() === "anthropic" && settings.aiMonthlyBudgetUsd > 0;
}

export async function analyzeMaterial(
  ctx: AnalysisContext,
  candidate: { id: string; url: string; publicationName: string | null; publishedOn: string | null },
  material: SourceMaterial,
  contentHash: string,
): Promise<AnalysisResult | "deferred"> {
  const heuristic = (notes: string | null): AnalysisResult => ({
    extraction: sanitizeExtraction(heuristicExtraction(material, candidate.publishedOn), material, ctx.today),
    method: "heuristic",
    model: null,
    notes,
  });

  if (!aiConfigured(ctx.settings)) return heuristic(null);

  // Cache: same content, same methodology, already analysed by the LLM.
  const { rows: cached } = await ctx.db.query<{ extraction: unknown; ai_model: string | null }>(
    `select extraction, ai_model from femicid.candidate_articles
      where content_hash = $1 and methodology_version = $2 and extraction_method = 'anthropic' and extraction is not null
      order by (id = $3) desc, analyzed_at desc limit 1`,
    [contentHash, METHODOLOGY_VERSION, candidate.id],
  );
  const reused = cached[0] ? readExtraction(cached[0].extraction) : null;
  if (reused) return { extraction: reused, method: "anthropic", model: cached[0].ai_model, notes: "Rezultat reutilizat: conținut identic analizat anterior." };

  const config = getAnthropicConfig();
  const price = priceFor(config.model);
  if (!price) {
    ctx.log("warn", `Prețul modelului ${config.model} nu este cunoscut; analiza AI a fost omisă.`);
    return heuristic("Analiza AI a fost omisă: prețul modelului configurat nu este cunoscut, deci bugetul nu poate fi respectat.");
  }
  // The per-run limit paces spending: the article (and the rest of the run) waits for the next run.
  if (ctx.settings.aiMaxCallsPerRun > 0 && ctx.aiCalls >= ctx.settings.aiMaxCallsPerRun) {
    ctx.aiPaused ??= AI_RUN_LIMIT_REASON;
    return "deferred";
  }
  const spent = await aiSpendThisMonth(ctx.db);
  const decision = budgetDecision({
    monthlyBudgetUsd: ctx.settings.aiMonthlyBudgetUsd,
    spentThisMonthUsd: spent.usd,
    callsThisRun: ctx.aiCalls,
    maxCallsPerRun: ctx.settings.aiMaxCallsPerRun,
    worstCaseUsd: worstCaseCost(promptLength(material), config.maxOutputTokens, price),
  });
  if (!decision.allowed) {
    if (ctx.manual || ctx.settings.aiMaxCallsPerRun <= 0) return heuristic(`Analiza AI a fost omisă: ${decision.reason}`);
    ctx.aiPaused = decision.reason;
    return "deferred";
  }

  ctx.aiCalls++;
  const result = await analyzeWithAnthropic(material, candidate, config);
  const cost = estimateCost(result.usage, priceFor(result.model) ?? price);
  ctx.aiCostUsd += cost;
  await ctx.db.query(
    `insert into femicid.ai_usage (provider, model, candidate_id, run_id, input_tokens, output_tokens, cache_read_tokens,
       cache_write_tokens, estimated_cost_usd, outcome)
     values ('anthropic', $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      result.model.slice(0, 100),
      candidate.id,
      ctx.runId,
      result.usage.inputTokens,
      result.usage.outputTokens,
      result.usage.cacheReadTokens,
      result.usage.cacheWriteTokens,
      cost,
      result.outcome,
    ],
  );
  if (result.outcome !== "ok") {
    ctx.log("warn", `Analiza AI nu a reușit: ${result.message}`);
    if (result.outcome === "error" && !ctx.manual) {
      // The API is failing (outage, no credit): the articles wait for the next run.
      ctx.aiPaused = result.message;
      return "deferred";
    }
    return heuristic(`${result.message} S-a folosit analiza automată pe bază de reguli.`);
  }
  return {
    extraction: withCounty(sanitizeExtraction(result.extraction, material, ctx.today), material.title),
    method: "anthropic",
    model: result.model,
    notes: null,
  };
}

export interface IncidentComparison {
  /** The record about the same incident; null for "a different incident". */
  sameAs: string | null;
  /** The AI's explanation, in Romanian. */
  reason: string;
}

/**
 * Asks the AI whether a femicide report is about one of the recorded cases
 * it could be about. Null when the AI could not answer (budget, API, invalid
 * answer).
 */
export async function compareIncident(
  ctx: AnalysisContext,
  /** Null when the report is a recorded case, not a discovered article. */
  candidateId: string | null,
  report: IncidentSummary,
  records: IncidentSummary[],
): Promise<IncidentComparison | null> {
  if (!aiConfigured(ctx.settings) || ctx.aiPaused || !records.length) return null;
  const config = getAnthropicConfig();
  const price = priceFor(config.model);
  if (!price) return null;
  const spent = await aiSpendThisMonth(ctx.db);
  const decision = budgetDecision({
    monthlyBudgetUsd: ctx.settings.aiMonthlyBudgetUsd,
    spentThisMonthUsd: spent.usd,
    // A comparison completes an analysis already paid for: the per-run limit does not stop it.
    callsThisRun: 0,
    maxCallsPerRun: 1,
    worstCaseUsd: worstCaseCost(SAME_INCIDENT_PROMPT.length + sameIncidentPrompt(report, records).length, SAME_INCIDENT_MAX_TOKENS, price),
  });
  if (!decision.allowed) return null;

  ctx.aiCalls++;
  const result = await compareWithAnthropic(report, records, config);
  const cost = estimateCost(result.usage, priceFor(result.model) ?? price);
  ctx.aiCostUsd += cost;
  await ctx.db.query(
    `insert into femicid.ai_usage (provider, model, candidate_id, run_id, input_tokens, output_tokens, cache_read_tokens,
       cache_write_tokens, estimated_cost_usd, outcome)
     values ('anthropic', $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      result.model.slice(0, 100),
      candidateId,
      ctx.runId,
      result.usage.inputTokens,
      result.usage.outputTokens,
      result.usage.cacheReadTokens,
      result.usage.cacheWriteTokens,
      cost,
      result.outcome,
    ],
  );
  if (result.outcome !== "ok") {
    ctx.log("warn", `Comparația AI nu a reușit: ${result.message}`);
    return null;
  }
  const { same_incident_id: sameAs, reason } = result.value;
  // Only an id from the list counts; anything else is treated as no answer.
  return sameAs === null || records.some((r) => r.id === sameAs) ? { sameAs, reason } : null;
}
