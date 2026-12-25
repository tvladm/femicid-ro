import "server-only";
import { writeAudit } from "@/lib/admin/audit";
import { betterPrimary, lockCaseIn, mergeLockedCases, rankedArticlesOf, rankPrimaryArticleIn, setPrimaryArticleIn, type CaseRow } from "@/lib/admin/cases";
import { AdminError } from "@/lib/admin/errors";
import { actorLabel, AI_ACTOR, type Actor, type AdminUser } from "@/lib/auth/types";
import { getPool, withTransaction, type Queryable } from "@/lib/db/pool";
import { formatQuantity } from "@/lib/formatting/plural";
import { getCounty, isCountyCode } from "@/lib/geography/counties";
import {
  aiSetupState,
  DUPLICATE_GROUPS_MAX_TOKENS,
  DUPLICATE_GROUPS_PROMPT,
  duplicateGroupsPrompt,
  findDuplicateGroupsWithAnthropic,
  getAnthropicConfig,
  type DuplicateRecord,
} from "./anthropic";
import { budgetDecision, estimateCost, priceFor, worstCaseCost } from "./costs";
import {
  labelCases,
  missingFacts,
  planDuplicateChecks,
  UNKNOWN_COUNTY_KEY,
  validGroups,
  type DuplicateCheckTask,
  type FillableFacts,
  type PublishedCaseFacts,
} from "./duplicate-plan";
import { LOCK_KEY } from "./pipeline";
import { aiSpendThisMonth, readIngestionSettings } from "./settings";

/**
 * "Caută duplicate cu AI" (owner's choice, 25 December 2026). Run by an
 * administrator once the queue is empty: the AI looks for published cases
 * that are the same incident; each group becomes one case, kept with the
 * article of the most trusted publication (SOURCE_RANKING), and the others
 * are merged into it (status "merged": off the site, kept in the database
 * and in the audit log, so a wrong merge can be traced). Facts the kept case
 * lacks are filled in from the merged ones when they agree. Every published
 * case also gets its best-ranked article as its one public source.
 */

const CASE_NOUN = { one: "caz", many: "cazuri" };
const GROUP_NOUN = { one: "grup", many: "grupuri" };
const CONCURRENCY = 4;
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

const auditActor = (actor: Actor) => ({ userId: actor.userId, label: actorLabel(actor) });

/** Every published case shows the article of its most trusted publication. */
async function rankAllPrimaries(admin: AdminUser): Promise<number> {
  const pool = getPool();
  const { rows } = await pool.query<{ id: string; primary_article_id: string | null }>(
    "select id, primary_article_id from femicid.cases where workflow_status = 'published'",
  );
  if (!rows.length) return 0;
  const byCase = Map.groupBy(await rankedArticlesOf(pool, rows.map((r) => r.id)), (a) => a.caseId);
  let changed = 0;
  for (const r of rows) {
    if (!betterPrimary(byCase.get(r.id) ?? [], r.primary_article_id)) continue;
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

/** When each group was last checked: the case list it saw, per group key. */
async function lastChecks(db: Queryable): Promise<Map<string, Date>> {
  const { rows } = await db.query<{ checked: Record<string, string> | null }>(
    "select details->'checked' as checked from femicid.audit_logs where action = 'duplicates.checked' order by occurred_at desc limit 200",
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

/** Merges one group in one transaction; null when fewer than two of its cases are still published. */
async function mergeGroup(
  admin: AdminUser,
  caseIds: string[],
  reason: string,
): Promise<{ keptTitle: string; mergedTitles: string[]; publicChanged: boolean } | null> {
  return withTransaction(async (db) => {
    const rows: CaseRow[] = [];
    for (const id of [...caseIds].sort()) {
      const row = await lockCaseIn(db, id);
      if (row && row.workflow_status === "published") rows.push(row);
    }
    if (rows.length < 2) return null;
    const articles = await rankedArticlesOf(db, rows.map((r) => r.id));
    const best = articles[0];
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
    if (fresh && fresh.primary_article_id !== best.id) await setPrimaryArticleIn(db, AI_ACTOR, fresh, best.id, { rule: "source_ranking", ...context });
    return { keptTitle: titleOf(keeper), mergedTitles: others.map(titleOf), publicChanged: true };
  });
}

function groupName(key: string): string {
  if (key === UNKNOWN_COUNTY_KEY) return "fără județ";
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
    const deadline = Date.now() + (options.maxMs ?? 240_000);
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
    let stopReason: string | null = null;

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

    const runTask = async (task: DuplicateCheckTask) => {
      if (stopReason || Date.now() > deadline) {
        left++;
        return;
      }
      const { labelOf, idOf } = labelCases(task.cases);
      const records: DuplicateRecord[] = task.cases.map((c) => ({
        id: labelOf.get(c.id)!,
        title: c.title,
        county: c.countyCode,
        incidentDate: c.incidentDate,
        locality: c.locality,
        ages: c.ages,
        relationship: c.relationship,
        reportedOn: c.reportedOn,
      }));
      const focus = task.focus?.map((id) => labelOf.get(id)!) ?? null;
      const spent = await aiSpendThisMonth(pool);
      const decision = budgetDecision({
        monthlyBudgetUsd: settings.aiMonthlyBudgetUsd,
        spentThisMonthUsd: spent.usd,
        callsThisRun: 0,
        maxCallsPerRun: 1,
        worstCaseUsd: worstCaseCost(DUPLICATE_GROUPS_PROMPT.length + duplicateGroupsPrompt(records, focus).length, DUPLICATE_GROUPS_MAX_TOKENS, price),
      });
      if (!decision.allowed) {
        stopReason = `Bugetul lunar pentru analiza AI nu mai ajunge (${decision.reason}).`;
        left++;
        return;
      }
      aiCalls++;
      const reply = await findDuplicateGroupsWithAnthropic(records, focus, config);
      const cost = estimateCost(reply.usage, priceFor(reply.model) ?? price);
      costUsd += cost;
      await pool.query(
        `insert into femicid.ai_usage (provider, model, run_id, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, estimated_cost_usd, outcome)
         values ('anthropic', $1, $2, $3, $4, $5, $6, $7, $8)`,
        [reply.model.slice(0, 100), runId, reply.usage.inputTokens, reply.usage.outputTokens, reply.usage.cacheReadTokens, reply.usage.cacheWriteTokens, cost, reply.outcome],
      );
      if (reply.outcome !== "ok") {
        failures++;
        log("warn", `${groupName(task.key)}: verificarea AI nu a reușit (${reply.message}). Se reia la apăsarea următoare.`);
        if (reply.outcome === "error") stopReason = reply.message;
        return;
      }
      for (const group of validGroups(reply.value.groups, idOf, task.focus)) {
        try {
          const merged = await serialMerge(() => mergeGroup(admin, group.caseIds, group.reason));
          if (!merged) continue;
          casesMerged += merged.mergedTitles.length;
          publicChanged = true;
          log(
            "info",
            `${groupName(task.key)}: păstrat „${merged.keptTitle}”; unit cu el: ${merged.mergedTitles.map((t) => `„${t}”`).join(", ")}. Motiv: ${group.reason}`,
          );
        } catch (error) {
          failures++;
          if (!(error instanceof AdminError)) console.error(error);
          log("warn", `${groupName(task.key)}: un grup nu a putut fi unit (${error instanceof AdminError ? error.message : "eroare neașteptată"}).`);
        }
      }
      checked[task.key] = loadedAt.toISOString();
    };

    const queue = [...tasks];
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
        for (let task = queue.shift(); task; task = queue.shift()) await runTask(task);
      }),
    );
    await mergeChain;

    const checkedCount = Object.keys(checked).length;
    if (stopReason) log("warn", `Verificarea s-a oprit: ${stopReason}`);
    log(
      "info",
      `Grupuri verificate: ${checkedCount}` +
        (unchanged ? `; fără schimbări de la ultima verificare: ${unchanged}` : "") +
        (left ? `; rămase pentru apăsarea următoare: ${left}` : "") +
        `. Cazuri unite: ${casesMerged}.`,
    );
    if (checkedCount) {
      await writeAudit(pool, auditActor(admin), {
        action: "duplicates.checked",
        entityType: "settings",
        entityId: null,
        caseId: null,
        details: { checked, casesMerged, primariesChanged, aiCalls },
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
