import "server-only";
import { writeAudit } from "@/lib/admin/audit";
import { lockCaseIn, reduceVictimsIn, withdrawByDefinitionIn } from "@/lib/admin/cases";
import { actorLabel, AI_ACTOR } from "@/lib/auth/types";
import { withTransaction, type Queryable } from "@/lib/db/pool";
import { aiConfigured, AI_RUN_LIMIT_REASON, type AnalysisContext } from "./analyze";
import {
  checkDefinitionWithAnthropic,
  DEFINITION_CHECK_MAX_TOKENS,
  DEFINITION_CHECK_PROMPT,
  definitionCheckPrompt,
  getAnthropicConfig,
  type DefinitionAnswer,
  type IncidentSummary,
} from "./anthropic";
import { ArticleReader } from "./article-page";
import { caseContexts } from "./case-context";
import { budgetDecision, estimateCost, priceFor, worstCaseCost } from "./costs";
import type { HostPolicy } from "./host-policy";
import { aiSpendThisMonth } from "./settings";

/**
 * One check of the cases published before the AI followed the definition on
 * /metodologie (it used to accept any killing of a woman; owner's choice, 29
 * December 2026). Each case is judged once, a few in every run, with its
 * articles read again where allowed. What does not meet the definition leaves
 * the site and stays in the database ("Retras"), with the reason in the audit
 * log; a case an administrator puts back is not checked again. Newer cases
 * were decided under the definition and are not checked, nor are the cases on
 * the list of Stop Femicidelor (see publishListedCase).
 */

/** Raised only when the definition itself changes; every published case is then checked again. */
export const DEFINITION_RULES_VERSION = "2026-12-v13";

const CONCURRENCY = 4;
/** Longest wait for the articles of one case; without them it is judged by the stored facts. */
const READING_MS = 40_000;
const READ_PER_CASE = 3;
const ARTICLES_PER_CASE = 8;
/** No case is started in the last part of the time given. */
const LAST_START_MS = 45_000;

export interface DefinitionCheckSummary {
  checked: number;
  withdrawn: number;
  victimsCorrected: number;
  unclear: number;
  left: number;
}

const AI = { userId: null, label: actorLabel(AI_ACTOR) };

async function casesToCheck(db: Queryable) {
  const { rows: started } = await db.query<{ at: Date }>(
    "select occurred_at as at from femicid.audit_logs where action = 'definition.check_started' and details->>'rules' = $1 order by id limit 1",
    [DEFINITION_RULES_VERSION],
  );
  if (!started[0]) {
    await writeAudit(db, AI, { action: "definition.check_started", entityType: "settings", entityId: null, caseId: null, details: { rules: DEFINITION_RULES_VERSION } });
  }
  const { rows } = await db.query<{
    id: string;
    title: string;
    county_code: string | null;
    incident_date: string | null;
    locality: string | null;
    perpetrator_relationship: string | null;
    reported_on: string | null;
    ages: (number | null)[] | null;
  }>(
    `select c.id, coalesce(c.display_title, pa.title) as title, c.county_code, c.incident_date, c.locality, c.perpetrator_relationship,
            pa.published_on::text as reported_on,
            (select array_agg(v.age order by v.position) from femicid.victims v where v.case_id = c.id) as ages
       from femicid.cases c join femicid.articles pa on pa.id = c.primary_article_id
      where c.workflow_status = 'published' and c.created_at < coalesce($2::timestamptz, now())
        and not exists (select 1 from femicid.audit_logs l
                         where l.case_id = c.id and l.action = 'case.definition_checked' and l.details->>'rules' = $1)
        and not exists (select 1 from femicid.audit_logs l join femicid.cases k on k.id = l.case_id
                         where (k.id = c.id or k.merged_into_id = c.id) and l.action = 'case.listed')
        and not exists (select 1 from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id
                          join femicid.candidate_articles k on k.url = a.url
                         where ca.case_id = c.id and k.extraction->>'femicide_basis' in ('partner', 'family', 'gender_motive'))
      order by c.created_at desc, c.id`,
    [DEFINITION_RULES_VERSION, started[0]?.at ?? null],
  );
  return rows;
}

/** Null when there is nothing to check, or the AI cannot be used now. */
export async function checkPublishedDefinition(ctx: AnalysisContext & { policy: HostPolicy }, until: number): Promise<DefinitionCheckSummary | null> {
  if (!aiConfigured(ctx.settings) || ctx.aiPaused || Date.now() > until - LAST_START_MS) return null;
  const config = getAnthropicConfig();
  const price = priceFor(config.model);
  if (!price) return null;
  const cases = await casesToCheck(ctx.db);
  if (!cases.length) return null;

  const summary: DefinitionCheckSummary = { checked: 0, withdrawn: 0, victimsCorrected: 0, unclear: 0, left: 0 };
  const contexts = await caseContexts(ctx.db, cases.map((c) => c.id));
  const reader = new ArticleReader(ctx.policy);
  const giveUp = AbortSignal.timeout(Math.max(1_000, until - Date.now()));

  const ask = async (record: IncidentSummary): Promise<DefinitionAnswer | null> => {
    if (ctx.aiPaused) return null;
    if (ctx.settings.aiMaxCallsPerRun > 0 && ctx.aiCalls >= ctx.settings.aiMaxCallsPerRun) {
      ctx.aiPaused = AI_RUN_LIMIT_REASON;
      return null;
    }
    const decision = budgetDecision({
      monthlyBudgetUsd: ctx.settings.aiMonthlyBudgetUsd,
      spentThisMonthUsd: (await aiSpendThisMonth(ctx.db)).usd,
      callsThisRun: ctx.aiCalls,
      maxCallsPerRun: ctx.settings.aiMaxCallsPerRun,
      worstCaseUsd: worstCaseCost(DEFINITION_CHECK_PROMPT.length + definitionCheckPrompt(record).length, DEFINITION_CHECK_MAX_TOKENS, price),
    });
    if (!decision.allowed) {
      ctx.aiPaused = decision.reason;
      return null;
    }
    ctx.aiCalls++;
    const reply = await checkDefinitionWithAnthropic(record, config, { maxRetries: 4, signal: giveUp });
    const cost = estimateCost(reply.usage, priceFor(reply.model) ?? price);
    ctx.aiCostUsd += cost;
    if (!(reply.outcome === "error" && reply.temporary)) {
      await ctx.db.query(
        `insert into femicid.ai_usage (provider, model, run_id, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, estimated_cost_usd, outcome)
         values ('anthropic', $1, $2, $3, $4, $5, $6, $7, $8)`,
        [reply.model.slice(0, 100), ctx.runId, reply.usage.inputTokens, reply.usage.outputTokens, reply.usage.cacheReadTokens, reply.usage.cacheWriteTokens, cost, reply.outcome],
      );
    }
    if (reply.outcome === "ok") return reply.value;
    ctx.log("warn", `Verificarea după definiția femicidului nu a reușit (${reply.message}). Se reia la rularea următoare.`);
    if (reply.outcome === "error" && !reply.temporary) ctx.aiPaused = reply.message;
    return null;
  };

  const check = async (c: (typeof cases)[number]): Promise<void> => {
    const context = contexts.get(c.id) ?? null;
    const readUntil = Math.min(Date.now() + READING_MS, until);
    const articles = await Promise.all(
      (context?.articles ?? []).slice(0, ARTICLES_PER_CASE).map(async (a, i) => ({
        label: `A${i + 1}`,
        url: a.url,
        title: a.title,
        publishedOn: a.publishedOn,
        canBeKept: true,
        text: i < READ_PER_CASE ? await reader.read(a.url, readUntil, i > 0) : null,
      })),
    );
    const answer = await ask({
      id: "R1",
      title: c.title,
      county: c.county_code,
      incidentDate: c.incident_date,
      locality: c.locality,
      ages: c.ages ?? [],
      relationship: c.perpetrator_relationship,
      reportedOn: c.reported_on,
      context,
      articles,
    });
    if (!answer) return;
    const reason = answer.reason.trim().slice(0, 500) || "Fără explicație.";
    const read = articles.some((a) => a.text);
    // A femicide verdict that names no part of the definition is not one. With no
    // article to read, too little is known to take the case off the site.
    const verdict = answer.verdict === "femicide" && answer.basis === "none" ? "not_femicide" : answer.verdict;
    const withdraw = verdict === "not_femicide" ? "excluded" : verdict === "unclear" && read ? "insufficient_information" : null;

    await withTransaction(async (db) => {
      const row = await lockCaseIn(db, c.id);
      // Withdrawn or merged in the meantime: that decision stands.
      if (!row || row.workflow_status !== "published") return;
      if (withdraw) {
        const why = withdraw === "excluded" ? "Nu corespunde definiției femicidului" : "Articolele nu arată că ar corespunde definiției femicidului";
        await withdrawByDefinitionIn(db, AI_ACTOR, row, withdraw, `${why}: ${reason}`);
        summary.withdrawn++;
        ctx.log("info", `Retras de pe site: „${c.title.slice(0, 120)}”. ${reason}`);
      } else {
        if (verdict === "unclear") summary.unclear++;
        if (verdict === "femicide" && (await reduceVictimsIn(db, AI_ACTOR, row, answer.women_ages))) summary.victimsCorrected++;
      }
      await writeAudit(db, AI, {
        action: "case.definition_checked",
        entityType: "case",
        entityId: c.id,
        caseId: c.id,
        details: { rules: DEFINITION_RULES_VERSION, verdict, basis: answer.basis, reason, articlesRead: articles.filter((a) => a.text).length },
      });
      summary.checked++;
    });
  };

  const queue = [...cases];
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length && !ctx.aiPaused && Date.now() < until - LAST_START_MS) {
        // One case that cannot be checked must not stop the others, or the run.
        await check(queue.shift()!).catch((error) => console.error(error));
      }
    }),
  );
  summary.left = cases.length - summary.checked;
  return summary;
}
