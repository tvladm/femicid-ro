/**
 * Cost estimation for the optional LLM analyser.
 *
 * Prices are list prices in US dollars per million tokens (Anthropic API,
 * as published in December 2026). They are estimates for budgeting only;
 * the provider's invoice is authoritative. They can be overridden with
 * FEMICID_AI_PRICE_INPUT_PER_MTOK / FEMICID_AI_PRICE_OUTPUT_PER_MTOK, which is
 * required for a model that is not in this table: without a price the
 * budget cannot be enforced, so the analyser refuses to call that model.
 */

export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

function price(input: number, output: number, cacheRead = input / 10): ModelPrice {
  return { input, output, cacheRead, cacheWrite: input * 1.25 };
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "claude-fable-5-2": price(8, 40, 0.2),
  "claude-opus-5-5": price(4, 20, 0.2),
  "claude-opus-5": price(5, 25),
  "claude-opus-4-8": price(5, 25),
  "claude-opus-4-7": price(5, 25),
  "claude-sonnet-5-5": price(2, 10, 0.1),
  "claude-sonnet-5": price(2, 10),
  "claude-sonnet-4-6": price(3, 15),
  "claude-haiku-5-5": price(0.1, 0.5),
  "claude-haiku-4-5": price(1, 5),
};

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

function envNumber(name: string, env: Record<string, string | undefined>): number | null {
  const raw = env[name]?.trim();
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** Price for a model, or null when it is unknown (and not overridden). */
export function priceFor(model: string, env: Record<string, string | undefined> = process.env): ModelPrice | null {
  const input = envNumber("FEMICID_AI_PRICE_INPUT_PER_MTOK", env);
  const output = envNumber("FEMICID_AI_PRICE_OUTPUT_PER_MTOK", env);
  if (input !== null && output !== null) return price(input, output);
  return MODEL_PRICES[model] ?? null;
}

export function estimateCost(usage: TokenUsage, p: ModelPrice): number {
  const usd =
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      usage.cacheReadTokens * p.cacheRead +
      usage.cacheWriteTokens * p.cacheWrite) /
    1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

/** Rough token count for budgeting before a call (about 3 characters per token for Romanian). */
export function approximateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

/**
 * Worst-case cost of one call: the whole prompt billed as uncached input plus
 * the maximum number of output tokens. Used to refuse a call that could
 * exceed the remaining monthly budget.
 */
export function worstCaseCost(promptChars: number, maxOutputTokens: number, p: ModelPrice): number {
  const base = estimateCost(
    { inputTokens: Math.ceil(promptChars / 3), outputTokens: maxOutputTokens, cacheReadTokens: 0, cacheWriteTokens: 0 },
    p,
  );
  return base * 1.25; // margin for tokenizer differences and cache writes
}

export type BudgetDecision = { allowed: true } | { allowed: false; reason: string };

/** Pure budget rule (the caller supplies this month's spend and this run's call count). */
export function budgetDecision(input: {
  monthlyBudgetUsd: number;
  spentThisMonthUsd: number;
  callsThisRun: number;
  maxCallsPerRun: number;
  worstCaseUsd: number;
}): BudgetDecision {
  if (input.monthlyBudgetUsd <= 0) return { allowed: false, reason: "Bugetul lunar pentru analiza AI este 0 (analiza AI este oprită)." };
  if (input.callsThisRun >= input.maxCallsPerRun) return { allowed: false, reason: "S-a atins numărul maxim de apeluri AI pentru această rulare." };
  if (input.spentThisMonthUsd + input.worstCaseUsd > input.monthlyBudgetUsd) {
    return { allowed: false, reason: "Bugetul lunar pentru analiza AI ar fi depășit." };
  }
  return { allowed: true };
}
