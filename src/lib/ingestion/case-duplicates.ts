import "server-only";
import { writeAudit } from "@/lib/admin/audit";
import { betterPrimary, chosenPrimaries, lockCaseIn, mergeLockedCases, rankedArticlesOf, rankPrimaryArticleIn, separatedPairs, setPrimaryArticleIn, type CaseRow } from "@/lib/admin/cases";
import { AdminError } from "@/lib/admin/errors";
import { actorLabel, AI_ACTOR, type Actor, type AdminUser } from "@/lib/auth/types";
import { getPool, withTransaction, type Queryable } from "@/lib/db/pool";
import { formatQuantity } from "@/lib/formatting/plural";
import { getCounty, isCountyCode } from "@/lib/geography/counties";
import {
  aiSetupState,
  DUPLICATE_GROUPS_MAX_TOKENS,
  duplicateRequest,
  findDuplicateGroupsWithAnthropic,
  getAnthropicConfig,
  type DuplicateGroupsAnswer,
  siteOf,
  type DuplicateStep,
  type IncidentSummary,
} from "./anthropic";
import { ArticleReader } from "./article-page";
import { caseContexts, type CaseContext } from "./case-context";
import { budgetDecision, estimateCost, priceFor, worstCaseCost } from "./costs";
import {
  ALL_CASES_KEY,
  clustersOf,
  DUPLICATE_RULES_VERSION,
  labelCases,
  missingFacts,
  PART_SIZE,
  partsOf,
  planDuplicateChecks,
  UNKNOWN_COUNTY_KEY,
  validGroups,
  type DuplicateCheckTask,
  type FillableFacts,
  type PublishedCaseFacts,
} from "./duplicate-plan";
import { HostPolicy } from "./host-policy";
import { LOCK_KEY } from "./pipeline";
import { aiSpendThisMonth, readIngestionSettings } from "./settings";

/**
 * "Caută duplicate cu AI" (owner's choice, 25 December 2026). Run by an
 * administrator once the queue is empty: the AI looks for published cases
 * that are the same incident, in two steps (owner's request, 26 December
 * 2026: it missed duplicates when it only saw headlines and bare facts, so it
 * now reads the articles). First it lists, per county and then over all
 * cases at once, every set of cases that could be one killing; then it decides
 * each set with all their articles, read again from their addresses (politely,
 * in memory only; the stored facts are used when a page cannot be read), and
 * chooses the one article that stays (owner's request, 29 December 2026; the
 * order of publications, SOURCE_RANKING, settles articles that are as good).
 * Each group becomes one case, the one with the chosen article, and the others
 * are merged into it (status "merged": off the site, kept in the database
 * and in the audit log, so a wrong merge can be traced). Facts the kept case
 * lacks are filled in from the merged ones when they agree. Every other
 * published case gets its best-ranked article as its one public source,
 * unless somebody chose another one.
 */

const CASE_NOUN = { one: "caz", many: "cazuri" };
const GROUP_NOUN = { one: "grup", many: "grupuri" };
/** Comparisons at the same time; each one mostly waits for the AI or for a site's pause. */
const CONCURRENCY = 8;
/** Longest wait for the articles of one set; the rest are compared by their stored facts. */
const READING_MS = 30_000;
/** No comparison starts in the last part of the run, so one that started can finish. */
const LAST_START_MS = 60_000;
/** Above this many cases, the first step sees the articles' addresses but not the notes about them. */
const NOTES_LIMIT = PART_SIZE;
/** Articles listed for each case in the second step, and how many of them are read again. */
const ARTICLES_PER_CASE = 8;
const READ_PER_CASE = 3;
/**
 * AI requests at the same time, and how often one is retried when the API
 * asks to slow down: small accounts have low limits per minute, and a limit
 * reached must slow the check, not end it.
 */
const AI_REQUESTS = 4;
const AI_RETRIES = 5;
/** A request still waiting this long after the last start is given up (the page's own limit is 300 s). */
const GRACE_MS = 60_000;
const MAX_LOG = 200;

export interface DuplicateCheckSummary {
  status: "succeeded" | "partial" | "skipped";
  message: string;
  casesMerged: number;
  primariesChanged: number;
  aiCalls: number;
  costUsd: number;
  publicChanged: boolean;
}

/** Runs at most `n` tasks at the same time; the others wait their turn. */
function limiter(n: number): <T>(fn: () => Promise<T>) => Promise<T> {
  let free = n;
  const waiting: (() => void)[] = [];
  return async (fn) => {
    if (free > 0) free--;
    else await new Promise<void>((r) => waiting.push(r));
    try {
      return await fn();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

const auditActor = (actor: Actor) => ({ userId: actor.userId, label: actorLabel(actor) });

/** Every published case shows the article of its most trusted publication, unless another one was chosen. */
async function rankAllPrimaries(admin: AdminUser): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query<{ id: string; primary_article_id: string | null }>(
    "select id, primary_article_id from femicid.cases where workflow_status = 'published'",
  );
  if (!rows.length) return 0;
  const ids = rows.map((r) => r.id);
  const byCase = Map.groupBy(await rankedArticlesOf(pool, ids), (a) => a.caseId);
  const chosen = await chosenPrimaries(pool, ids);
  let changed = 0;
  for (const r of rows) {
    if (chosen.has(r.id) || !betterPrimary(byCase.get(r.id) ?? [], r.primary_article_id)) continue;
    const done = await withTransaction(async (db) => {
      const row = await lockCaseIn(db, r.id);
      return row && row.workflow_status === "published" ? rankPrimaryArticleIn(db, admin, row) : false;
    });
    if (done) changed++;
  }
  return changed;
}

async function publishedFacts(db: Queryable): Promise<PublishedCaseFacts[]> {
  const { rows } = await db.query<{
    id: string;
    title: string;
    county_code: string | null;
    incident_date: string | null;
    locality: string | null;
    perpetrator_relationship: string | null;
    reported_on: string | null;
    updated_at: Date;
    ages: (number | null)[] | null;
  }>(
    `select c.id, coalesce(c.display_title, pa.title) as title, c.county_code, c.incident_date, c.locality,
            c.perpetrator_relationship, pa.published_on::text as reported_on, c.updated_at,
            (select array_agg(v.age order by v.position) from femicid.victims v where v.case_id = c.id) as ages
       from femicid.cases c join femicid.articles pa on pa.id = c.primary_article_id
      where c.workflow_status = 'published'
      order by coalesce(c.incident_date, pa.published_on::text), c.id`,
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    countyCode: r.county_code,
    incidentDate: r.incident_date,
    locality: r.locality,
    ages: r.ages ?? [],
    relationship: r.perpetrator_relationship,
    reportedOn: r.reported_on,
    updatedAt: r.updated_at,
  }));
}

/** When each group was last checked under the current methodology (older checks do not count). */
async function lastChecks(db: Queryable): Promise<Map<string, Date>> {
  const { rows } = await db.query<{ checked: Record<string, string> | null }>(
    "select details->'checked' as checked from femicid.audit_logs where action = 'duplicates.checked' and details->>'methodology' = $1 order by occurred_at desc limit 200",
    [DUPLICATE_RULES_VERSION],
  );
  const out = new Map<string, Date>();
  for (const r of rows) {
    for (const [key, at] of Object.entries(r.checked ?? {})) {
      const d = new Date(at);
      if (!Number.isNaN(d.getTime()) && (!out.has(key) || out.get(key)! < d)) out.set(key, d);
    }
  }
  return out;
}

const FILL_LABELS: Record<keyof FillableFacts, string> = {
  county_code: "countyCode",
  locality: "locality",
  area_type: "areaType",
  incident_date: "incidentDate",
  incident_date_precision: "incidentDatePrecision",
  perpetrator_relationship: "perpetratorRelationship",
  previous_violence_reported: "previousViolenceReported",
  protection_order_issued: "protectionOrderIssued",
  previous_threats_documented: "previousThreatsDocumented",
};

/**
 * Merges one group in one transaction; null when fewer than two of its cases
 * are still published. The article an administrator chose for one of the cases
 * stays; then the one the AI chose; then the most trusted publication's.
 */
async function mergeGroup(
  admin: AdminUser,
  caseIds: string[],
  reason: string,
  choice: { articleId: string; reason: string } | null,
): Promise<{ keptId: string; keptArticleId: string; keptTitle: string; keptSite: string; keptReason: string | null; mergedIds: string[]; mergedTitles: string[] } | null> {
  return withTransaction(async (db) => {
    // A case merged moments ago (it can be in two comparisons) stands for the case that kept it.
    const { rows: current } = await db.query<{ id: string }>(
      `with recursive final as (
         select id, merged_into_id, 0 as depth from femicid.cases where id = any($1::uuid[])
         union all
         select c.id, c.merged_into_id, f.depth + 1 from final f join femicid.cases c on c.id = f.merged_into_id where f.depth < 10
       )
       select distinct id::text as id from final where merged_into_id is null order by 1`,
      [caseIds],
    );
    const rows: CaseRow[] = [];
    for (const { id } of current) {
      const row = await lockCaseIn(db, id);
      if (row && row.workflow_status === "published") rows.push(row);
    }
    // Cases that were merged once and then separated are different incidents.
    for (const pair of await separatedPairs(db, rows.map((r) => r.id))) {
      const [separated, from] = pair.map((id) => rows.findIndex((r) => r.id === id));
      if (separated >= 0 && from >= 0) rows.splice(separated, 1);
    }
    if (rows.length < 2) return null;
    const articles = await rankedArticlesOf(db, rows.map((r) => r.id));
    const byAdmin = [...(await chosenPrimaries(db, rows.map((r) => r.id)))].filter(([, by]) => by === "admin").map(([id]) => rows.find((r) => r.id === id)!.primary_article_id);
    const adminChoice = byAdmin.length === 1 ? articles.find((a) => a.id === byAdmin[0]) : undefined;
    const aiChoice = choice && !adminChoice ? articles.find((a) => a.id === choice.articleId && !a.provisional) : undefined;
    const best = adminChoice ?? aiChoice ?? articles[0];
    if (!best) return null;
    const keeper = rows.find((r) => r.id === best.caseId)!;
    const others = rows.filter((r) => r !== keeper);
    const context = { method: "ai_duplicate_check", reason, requestedBy: actorLabel(admin) };
    const titleOf = (r: CaseRow) => r.display_title ?? articles.find((a) => a.id === r.primary_article_id)?.title ?? "";

    const fill = missingFacts(keeper, others);
    const fields = Object.keys(fill) as (keyof FillableFacts)[];
    if (fields.length) {
      await db.query(
        `update femicid.cases set ${fields.map((f, i) => `${f} = $${i + 2}`).join(", ")} where id = $1`,
        [keeper.id, ...fields.map((f) => fill[f])],
      );
      await writeAudit(db, auditActor(AI_ACTOR), {
        action: "case.updated",
        entityType: "case",
        entityId: keeper.id,
        caseId: keeper.id,
        details: { changes: Object.fromEntries(fields.map((f) => [FILL_LABELS[f], { from: null, to: fill[f] }])), ...context },
      });
    }
    for (const other of others) await mergeLockedCases(db, AI_ACTOR, other, keeper, context);
    const fresh = await lockCaseIn(db, keeper.id);
    if (fresh && fresh.primary_article_id !== best.id) await setPrimaryArticleIn(db, AI_ACTOR, fresh, best.id, { rule: aiChoice ? "ai_choice" : "source_ranking", ...context });
    if (aiChoice) {
      await writeAudit(db, auditActor(AI_ACTOR), {
        action: "case.source_chosen",
        entityType: "case",
        entityId: keeper.id,
        caseId: keeper.id,
        details: { articleId: best.id, url: best.url, reason: choice!.reason, method: context.method, requestedBy: context.requestedBy },
      });
    }
    return {
      keptId: keeper.id,
      keptArticleId: best.id,
      keptTitle: keeper.display_title ?? best.title,
      keptSite: siteOf(best.url),
      keptReason: aiChoice ? choice!.reason : null,
      mergedIds: others.map((r) => r.id),
      mergedTitles: others.map(titleOf),
    };
  });
}

function groupName(key: string): string {
  if (key === UNKNOWN_COUNTY_KEY) return "fără județ";
  if (key === ALL_CASES_KEY) return "toate cazurile";
  return isCountyCode(key) ? getCounty(key).name : key;
}

export async function checkPublishedDuplicates(admin: AdminUser, options: { maxMs?: number } = {}): Promise<DuplicateCheckSummary> {
  const setup = aiSetupState();
  if (setup !== "ready") throw new AdminError("Analiza AI nu este configurată pe server, iar verificarea duplicatelor are nevoie de ea.");
  const pool = getPool();
  const settings = await readIngestionSettings(pool);
  if (settings.aiMonthlyBudgetUsd <= 0) throw new AdminError("Bugetul lunar pentru analiza AI este 0. Măriți-l mai jos, apoi încercați din nou.");
  const config = getAnthropicConfig();
  const price = priceFor(config.model);
  if (!price) throw new AdminError("Prețul modelului AI nu este cunoscut, deci bugetul nu poate fi respectat.");

  const lockClient = await pool.connect();
  let locked = false;
  try {
    locked = (await lockClient.query<{ ok: boolean }>("select pg_try_advisory_lock($1) as ok", [LOCK_KEY])).rows[0].ok;
    if (!locked) {
      return { status: "skipped", message: "O sincronizare este în desfășurare. Încercați din nou peste câteva minute.", casesMerged: 0, primariesChanged: 0, aiCalls: 0, costUsd: 0, publicChanged: false };
    }
    const deadline = Date.now() + (options.maxMs ?? 210_000);
    const lines: { at: string; level: "info" | "warn" | "error"; message: string }[] = [];
    const log = (level: "info" | "warn" | "error", message: string) => {
      if (lines.length < MAX_LOG) lines.push({ at: new Date().toISOString(), level, message: message.length > 300 ? `${message.slice(0, 299)}…` : message });
    };
    const { rows: run } = await pool.query<{ id: string }>(
      "insert into femicid.ingestion_runs (trigger, triggered_by) values ('manual', $1) returning id",
      [admin.userId],
    );
    const runId = run[0].id;
    log("info", "Verificare duplicate cu AI între cazurile publicate.");

    let aiCalls = 0;
    let costUsd = 0;
    let failures = 0;
    let casesMerged = 0;
    let publicChanged = false;
    let setsDecided = 0;
    let stopReason = null as string | null;

    const primariesChanged = await rankAllPrimaries(admin);
    if (primariesChanged) {
      publicChanged = true;
      log("info", `Sursa afișată a fost schimbată la ${formatQuantity(primariesChanged, CASE_NOUN)}: acum este publicația cea mai de încredere.`);
    }

    const loadedAt = (await pool.query<{ now: Date }>("select now()")).rows[0].now;
    const cases = await publishedFacts(pool);
    const { tasks, unchanged } = planDuplicateChecks(cases, await lastChecks(pool));
    const checked: Record<string, string> = {};
    let left = 0;

    // Merges run one at a time: a case can appear in a county group and in the "no county" group.
    let mergeChain: Promise<unknown> = Promise.resolve();
    const serialMerge = <T>(fn: () => Promise<T>): Promise<T> => {
      const next = mergeChain.then(fn, fn);
      mergeChain = next.catch(() => undefined);
      return next;
    };

    const contexts = tasks.length ? await caseContexts(pool, cases.map((c) => c.id)) : new Map<string, CaseContext>();
    const reader = new ArticleReader(new HostPolicy(pool, settings.minHostIntervalSeconds));

    const giveUp = AbortSignal.timeout(Math.max(1_000, deadline + GRACE_MS - Date.now()));
    const aiTurn = limiter(AI_REQUESTS);

    /** One AI request within the budget; null when it could not be made or its answer is unusable. */
    const ask = async (key: string, step: DuplicateStep, records: IncidentSummary[], focus: string[] | null): Promise<DuplicateGroupsAnswer | null> => {
      const request = duplicateRequest(step, records, focus);
      const spent = await aiSpendThisMonth(pool);
      const decision = budgetDecision({
        monthlyBudgetUsd: settings.aiMonthlyBudgetUsd,
        spentThisMonthUsd: spent.usd,
        callsThisRun: 0,
        maxCallsPerRun: 1,
        worstCaseUsd: worstCaseCost(request.system.length + request.user.length, DUPLICATE_GROUPS_MAX_TOKENS, price),
      });
      if (!decision.allowed) {
        stopReason = `Bugetul lunar pentru analiza AI nu mai ajunge (${decision.reason}).`;
        return null;
      }
      const reply = await aiTurn(async () => {
        if (stopReason || giveUp.aborted) return null;
        aiCalls++;
        return findDuplicateGroupsWithAnthropic(step, request, config, { maxRetries: AI_RETRIES, signal: giveUp });
      });
      if (!reply) return null;
      const cost = estimateCost(reply.usage, priceFor(reply.model) ?? price);
      costUsd += cost;
      // A temporary refusal costs nothing, and must not make the next synchronization think the API is failing.
      if (!(reply.outcome === "error" && reply.temporary)) {
        await pool.query(
          `insert into femicid.ai_usage (provider, model, run_id, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, estimated_cost_usd, outcome)
           values ('anthropic', $1, $2, $3, $4, $5, $6, $7, $8)`,
          [reply.model.slice(0, 100), runId, reply.usage.inputTokens, reply.usage.outputTokens, reply.usage.cacheReadTokens, reply.usage.cacheWriteTokens, cost, reply.outcome],
        );
      }
      if (reply.outcome !== "ok") {
        failures++;
        log("warn", `${groupName(key)}: verificarea AI nu a reușit (${reply.message}). Se reia la apăsarea următoare.`);
        if (reply.outcome === "error" && !reply.temporary) stopReason = reply.message;
        return null;
      }
      return reply.value;
    };

    const byId = new Map(cases.map((c) => [c.id, c]));
    const recordOf = (c: PublishedCaseFacts, label: string, context: CaseContext | null): IncidentSummary => ({
      id: label,
      title: c.title,
      county: c.countyCode,
      incidentDate: c.incidentDate,
      locality: c.locality,
      ages: c.ages,
      relationship: c.relationship,
      reportedOn: c.reportedOn,
      context,
    });

    /** Cases merged during this run, and the case that stands for each. */
    const keptBy = new Map<string, string>();
    const current = (id: string): string => (keptBy.has(id) ? current(keptBy.get(id)!) : id);
    /** The sets decided in this run; the last pass does not ask about them again. */
    const decidedSets: Set<string>[] = [];

    /** First step for one list of cases: the sets that could be one killing. Null when it must be asked again. */
    const propose = async (key: string, list: PublishedCaseFacts[], focus: string[] | null): Promise<string[][] | null> => {
      const { labelOf, idOf } = labelCases(list);
      const records = list.map((c) => {
        const context = contexts.get(c.id) ?? null;
        const notes = list.length <= NOTES_LIMIT || Boolean(focus?.includes(c.id));
        return recordOf(c, labelOf.get(c.id)!, notes || !context ? context : { ...context, otherHeadlines: [], summary: null, reasons: [] });
      });
      const answer = await ask(key, "proposal", records, focus?.map((id) => labelOf.get(id)!) ?? null);
      return answer && validGroups(answer.groups, idOf, focus).map((g) => g.caseIds);
    };

    /** Decides one set of similar cases with their articles, and merges the groups found. False when it must be asked again. */
    const decideCluster = async (key: string, ids: string[]): Promise<boolean> => {
      if (stopReason || Date.now() > deadline) return false;
      const cluster = [...new Set(ids.map(current))].map((id) => byId.get(id)!);
      if (cluster.length < 2) return true;
      const until = Math.min(Date.now() + READING_MS, deadline);
      const articles = cluster.map((c) => (contexts.get(c.id)?.articles ?? []).slice(0, ARTICLES_PER_CASE));
      const texts = new Map<string, string>();
      await Promise.all(
        articles.flatMap((list) =>
          list.slice(0, READ_PER_CASE).map(async (a, i) => {
            const text = await reader.read(a.url, until, i > 0);
            if (text) texts.set(a.id, text);
          }),
        ),
      );
      const { labelOf, idOf } = labelCases(cluster);
      const articleOf = new Map<string, string>();
      const records = cluster.map((c, i) => ({
        ...recordOf(c, labelOf.get(c.id)!, contexts.get(c.id) ?? null),
        articles: articles[i].map((a) => {
          const label = `A${articleOf.size + 1}`;
          articleOf.set(label, a.id);
          return { label, url: a.url, title: a.title, publishedOn: a.publishedOn, canBeKept: !a.provisional, text: texts.get(a.id) ?? null };
        }),
      }));
      const answer = await ask(key, "decision", records, null);
      if (!answer) return false;
      setsDecided++;
      decidedSets.push(new Set([...ids, ...cluster.map((c) => c.id)]));
      for (const group of validGroups(answer.groups, idOf, null)) {
        // An article that is not in the list, or belongs to a case outside the group, is not a choice (mergeGroup falls back to the ranking).
        const articleId = group.keep ? articleOf.get(group.keep) : undefined;
        const choice = articleId ? { articleId, reason: group.keepReason } : null;
        try {
          const merged = await serialMerge(() => mergeGroup(admin, group.caseIds, group.reason, choice));
          if (!merged) continue;
          casesMerged += merged.mergedIds.length;
          publicChanged = true;
          for (const id of merged.mergedIds) keptBy.set(id, merged.keptId);
          const kept = contexts.get(merged.keptId);
          if (kept) {
            const all = [kept.articles, ...merged.mergedIds.map((id) => contexts.get(id)?.articles ?? [])].flat();
            kept.articles = [...all.filter((a) => a.id === merged.keptArticleId), ...all.filter((a) => a.id !== merged.keptArticleId)];
          }
          log(
            "info",
            `${groupName(key)}: păstrat „${merged.keptTitle}” (${merged.keptSite})${merged.keptReason ? `, ales de AI: ${merged.keptReason}` : ""}`,
          );
          log("info", `Unit cu el: ${merged.mergedTitles.map((t) => `„${t}”`).join(", ")}. Motiv: ${group.reason}`);
        } catch (error) {
          failures++;
          if (!(error instanceof AdminError)) console.error(error);
          log("warn", `${groupName(key)}: un grup nu a putut fi unit (${error instanceof AdminError ? error.message : "eroare neașteptată"}).`);
        }
      }
      return true;
    };

    const finish = (task: DuplicateCheckTask, complete: boolean) => {
      if (complete) checked[task.key] = loadedAt.toISOString();
      else left++;
    };

    const runTask = async (task: DuplicateCheckTask) => {
      if (stopReason || Date.now() > deadline - LAST_START_MS) return finish(task, false);
      const proposed = await propose(task.key, task.cases, task.focus);
      if (!proposed) return finish(task, false);
      const clusters = clustersOf([...task.pairs, ...proposed], task.cases.map((c) => c.id));
      const decided = await Promise.all(clusters.map((ids) => decideCluster(task.key, ids)));
      finish(task, decided.every(Boolean));
    };

    // The pass over all cases is asked for at once, but decided last: most of its sets were then decided with their county.
    const overall = tasks.find((t) => t.key === ALL_CASES_KEY) ?? null;
    const overallProposals =
      overall && Date.now() <= deadline - LAST_START_MS ? Promise.all(partsOf(overall.cases).map((part) => propose(ALL_CASES_KEY, part, null))) : null;

    overallProposals?.catch(() => undefined); // Awaited below; a failure must not surface before that.

    const atOnce = async <T>(items: T[], run: (item: T) => Promise<void>): Promise<void> => {
      const queue = [...items];
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
          for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item);
        }),
      );
    };
    await atOnce(tasks.filter((t) => t !== overall), runTask);

    if (overall) {
      const proposals = (await overallProposals) ?? [null];
      const known = (ids: string[]) => decidedSets.some((set) => ids.every((id) => set.has(id)));
      const groups = [...overall.pairs, ...proposals.flatMap((p) => p ?? [])].filter((ids) => !known(ids));
      const clusters = clustersOf(groups.map((ids) => [...new Set(ids.map(current))]), overall.cases.map((c) => c.id))
        // Sets in which nothing changed since they were last decided keep their answer.
        .filter((ids) => !overall.since || ids.some((id) => byId.get(id)!.updatedAt > overall.since! || [...keptBy.values()].includes(id)));
      let complete = proposals.every((p) => p !== null);
      await atOnce(clusters, async (ids) => {
        if (!(await decideCluster(ALL_CASES_KEY, ids))) complete = false;
      });
      finish(overall, complete);
    }
    await mergeChain;

    const checkedCount = Object.keys(checked).length;
    if (stopReason) log("warn", `Verificarea s-a oprit: ${stopReason}`);
    log(
      "info",
      `Grupuri verificate: ${checkedCount}` +
        (unchanged ? `; fără schimbări de la ultima verificare: ${unchanged}` : "") +
        (left ? `; rămase pentru apăsarea următoare: ${left}` : "") +
        `. Seturi de cazuri asemănătoare comparate: ${setsDecided}; articole recitite: ${reader.pagesRead}. Cazuri unite: ${casesMerged}.`,
    );
    if (checkedCount) {
      await writeAudit(pool, auditActor(admin), {
        action: "duplicates.checked",
        entityType: "settings",
        entityId: null,
        caseId: null,
        details: { checked, methodology: DUPLICATE_RULES_VERSION, casesMerged, primariesChanged, aiCalls },
      });
    }
    const status = failures || left ? "partial" : "succeeded";
    await pool.query(
      `update femicid.ingestion_runs set finished_at = now(), status = $2, ai_calls = $3, failures = $4, estimated_cost_usd = $5, log = $6 where id = $1`,
      [runId, status, aiCalls, failures, costUsd, JSON.stringify(lines)],
    );

    const parts = [
      checkedCount || unchanged
        ? `Am verificat ${formatQuantity(checkedCount, GROUP_NOUN)} de cazuri${unchanged ? ` (${unchanged} fără schimbări de la ultima verificare au fost sărite)` : ""}.`
        : "Nu există cel puțin două cazuri publicate în același județ, deci nu există ce compara.",
      casesMerged === 1
        ? "Un caz duplicat a fost unit cu cazul păstrat."
        : casesMerged
          ? `${formatQuantity(casesMerged, CASE_NOUN)} duplicate au fost unite cu cazurile păstrate.`
          : "Nu am găsit duplicate.",
      primariesChanged ? `Sursa afișată a fost schimbată la ${formatQuantity(primariesChanged, CASE_NOUN)}.` : "",
      left ? `Mai sunt ${formatQuantity(left, GROUP_NOUN)} neverificate: apăsați din nou.` : "",
      stopReason ? `Oprire: ${stopReason}` : "",
      "Detaliile sunt în „Rulări recente”.",
    ];
    return { status, message: parts.filter(Boolean).join(" "), casesMerged, primariesChanged, aiCalls, costUsd, publicChanged };
  } finally {
    if (locked) await lockClient.query("select pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    lockClient.release();
  }
}
