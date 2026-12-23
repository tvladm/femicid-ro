import "server-only";
import type { Queryable } from "@/lib/db/pool";
import { analyzeWithAnthropic, getAiProvider, getAnthropicConfig, promptLength } from "./anthropic";
import { budgetDecision, estimateCost, priceFor, worstCaseCost } from "./costs";
import { METHODOLOGY_VERSION, readExtraction, sanitizeExtraction, type Extraction, type SourceMaterial } from "./extraction";
import { heuristicExtraction } from "./heuristic";
import { aiSpendThisMonth, type IngestionSettings } from "./settings";

/**
 * Chooses the analyser for one article and runs it:
 * - an identical article (same content hash and methodology) that was
 *   already analysed by the preferred method is reused, so unchanged
 *   content is never sent to the LLM twice;
 * - the LLM is used only when configured, only for an article the rules see
 *   as a possible femicide (those that reach "De analizat"), and only when
 *   the budget allows it; past the per-run call limit the article is
 *   "deferred" to the next run;
 * - otherwise (or when the LLM fails) the free rule-based analyser is used.
 */

export interface AnalysisContext {
  db: Queryable;
  runId: string | null;
  settings: IngestionSettings;
  today: string;
  aiCalls: number;
  aiCostUsd: number;
  log: (level: "info" | "warn" | "error", message: string) => void;
}

export interface AnalysisResult {
  extraction: Extraction;
  method: "heuristic" | "anthropic";
  model: string | null;
  notes: string | null;
}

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

  // The AI analyses only the articles the rules send to "De analizat" (a
  // possible femicide); everything else keeps the free rule-based result.
  const rules = heuristic(null);
  if (rules.extraction.classification !== "possible_femicide") return rules;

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
  // The per-run limit paces spending: the article waits for the next run.
  if (ctx.settings.aiMaxCallsPerRun > 0 && ctx.aiCalls >= ctx.settings.aiMaxCallsPerRun) return "deferred";
  const spent = await aiSpendThisMonth(ctx.db);
  const decision = budgetDecision({
    monthlyBudgetUsd: ctx.settings.aiMonthlyBudgetUsd,
    spentThisMonthUsd: spent.usd,
    callsThisRun: ctx.aiCalls,
    maxCallsPerRun: ctx.settings.aiMaxCallsPerRun,
    worstCaseUsd: worstCaseCost(promptLength(material), config.maxOutputTokens, price),
  });
  if (!decision.allowed) return heuristic(`Analiza AI a fost omisă: ${decision.reason}`);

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
    return heuristic(`${result.message} S-a folosit analiza automată pe bază de reguli.`);
  }
  return {
    extraction: sanitizeExtraction(result.extraction, material, ctx.today),
    method: "anthropic",
    model: result.model,
    notes: null,
  };
}
