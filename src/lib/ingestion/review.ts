import "server-only";
import type pg from "pg";
import { addArticleIn, createCaseIn, publishListedCase, type MutationResult } from "@/lib/admin/cases";
import { writeAudit, type AuditActor } from "@/lib/admin/audit";
import { AdminError } from "@/lib/admin/errors";
import { normalizeArticleUrl } from "@/lib/admin/urls";
import type { ArticleFields, CaseFields } from "@/lib/admin/validation";
import { actorLabel, type AdminUser } from "@/lib/auth/types";
import { getPool, withTransaction } from "@/lib/db/pool";
import { AI_REANALYSIS_WHERE } from "./analyze";
import { METHODOLOGY_VERSION } from "./extraction";
import { placeholderTitle, runSync, type RunSummary } from "./pipeline";

/**
 * Editorial decisions on candidate articles. Every decision is made by a
 * signed-in editor (callers check requireAdmin) and recorded in the audit
 * log in the same transaction. Approving never publishes anything: it
 * creates a draft case that goes through the normal publication workflow.
 */

import { REVIEWABLE, type CandidateStatus } from "./statuses";

export { REVIEWABLE, type CandidateStatus };

function actorOf(admin: AdminUser): AuditActor {
  return { userId: admin.userId, label: actorLabel(admin) };
}

interface LockedCandidate {
  id: string;
  url: string;
  title: string;
  status: CandidateStatus;
  updated_at: Date;
}

async function lockCandidate(db: pg.PoolClient, id: string): Promise<LockedCandidate> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AdminError("Articolul nu există.");
  const { rows } = await db.query<LockedCandidate>(
    "select id, url, title, status, updated_at from femicid.candidate_articles where id = $1 for update",
    [id],
  );
  if (!rows[0]) throw new AdminError("Articolul nu există sau a fost șters.");
  return rows[0];
}

const STALE = "Articolul a fost modificat între timp de alt administrator. Reîncărcați pagina.";

function assertReviewable(c: LockedCandidate, version: string) {
  if (c.updated_at.toISOString() !== version) throw new AdminError(STALE);
  if (!(REVIEWABLE as readonly string[]).includes(c.status)) {
    throw new AdminError("Asupra acestui articol s-a luat deja o decizie.");
  }
}

/** Creates a draft case from the candidate (with the editor's corrected fields). */
export async function approveCandidate(
  admin: AdminUser,
  id: string,
  version: string,
  fields: CaseFields,
  article: ArticleFields,
): Promise<MutationResult> {
  return withTransaction(async (db) => {
    const c = await lockCandidate(db, id);
    assertReviewable(c, version);
    const result = await createCaseIn(db, admin, fields, article, { fromCandidate: id });
    await db.query(
      `update femicid.candidate_articles set status = 'approved', case_id = $2, reviewed_by = $3, reviewed_at = now()
       where id = $1`,
      [id, result.caseId, admin.userId],
    );
    await writeAudit(db, actorOf(admin), {
      action: "candidate.approved",
      entityType: "candidate",
      entityId: id,
      caseId: result.caseId,
      details: { url: article.url, title: article.title, previousStatus: c.status },
    });
    return result;
  });
}

/** Adds the candidate as a source of an existing case. */
export async function associateCandidate(
  admin: AdminUser,
  id: string,
  version: string,
  caseId: string,
  article: ArticleFields,
): Promise<MutationResult> {
  if (!/^[0-9a-f-]{36}$/i.test(caseId)) throw new AdminError("Identificatorul cazului nu este valid.", "caseId");
  return withTransaction(async (db) => {
    const c = await lockCandidate(db, id);
    assertReviewable(c, version);
    const { rowCount } = await db.query("select 1 from femicid.cases where id = $1", [caseId]);
    if (!rowCount) throw new AdminError("Cazul nu există. Verificați identificatorul.", "caseId");
    const result = await addArticleIn(db, admin, caseId, article, false, { fromCandidate: id });
    await db.query(
      `update femicid.candidate_articles set status = 'associated', case_id = $2, reviewed_by = $3, reviewed_at = now()
       where id = $1`,
      [id, caseId, admin.userId],
    );
    await writeAudit(db, actorOf(admin), {
      action: "candidate.associated",
      entityType: "candidate",
      entityId: id,
      caseId,
      details: { url: article.url, title: article.title, previousStatus: c.status },
    });
    return result;
  });
}

/**
 * Rejects the candidate. The extracted facts, evidence quotes and summary
 * are deleted; only the URL, headline and reason are kept (so the same
 * article is not imported again), and the row is removed after 12 months.
 */
export async function rejectCandidate(admin: AdminUser, id: string, version: string, reason: string): Promise<void> {
  const text = reason.trim();
  if (!text) throw new AdminError("Scrieți motivul respingerii.", "reason");
  if (text.length > 500) throw new AdminError("Motivul poate avea cel mult 500 de caractere.", "reason");
  await withTransaction(async (db) => {
    const c = await lockCandidate(db, id);
    assertReviewable(c, version);
    await db.query(
      `update femicid.candidate_articles set status = 'rejected', rejection_reason = $2, reviewed_by = $3, reviewed_at = now(),
         extraction = null, summary = null, analysis_notes = null, duplicate_matches = '[]'::jsonb, review_note = null
       where id = $1`,
      [id, text, admin.userId],
    );
    await writeAudit(db, actorOf(admin), {
      action: "candidate.rejected",
      entityType: "candidate",
      entityId: id,
      details: { url: c.url, title: c.title, reason: text, previousStatus: c.status },
    });
  });
}

/** Marks the candidate for more verification, saves it for later, or returns it to the queue. */
export async function setCandidateStatus(
  admin: AdminUser,
  id: string,
  version: string,
  status: "needs_verification" | "saved" | "pending_review",
  note: string | null,
): Promise<void> {
  const text = note?.trim() || null;
  if (text && text.length > 2000) throw new AdminError("Nota poate avea cel mult 2000 de caractere.", "note");
  await withTransaction(async (db) => {
    const c = await lockCandidate(db, id);
    assertReviewable(c, version);
    await db.query(
      "update femicid.candidate_articles set status = $2, review_note = coalesce($3, review_note), reviewed_by = $4, reviewed_at = now() where id = $1",
      [id, status, text, admin.userId],
    );
    // The note is internal and is not copied into the audit log.
    await writeAudit(db, actorOf(admin), {
      action: `candidate.${status}`,
      entityType: "candidate",
      entityId: id,
      details: { from: c.status, to: status, noteChanged: Boolean(text) },
    });
  });
}

/**
 * Queues the candidate again (for example after the AI provider was
 * enabled or the page changed). An unchanged article is not sent to the
 * LLM again: its cached result is reused.
 */
export async function requeueCandidate(admin: AdminUser, id: string, version: string): Promise<void> {
  await withTransaction(async (db) => {
    const c = await lockCandidate(db, id);
    if (c.updated_at.toISOString() !== version) throw new AdminError(STALE);
    if (!([...REVIEWABLE, "failed"] as readonly string[]).includes(c.status)) {
      throw new AdminError("Asupra acestui articol s-a luat deja o decizie.");
    }
    await db.query(
      "update femicid.candidate_articles set status = 'queued', attempts = 0, next_attempt_at = null, locked_until = null, last_error = null where id = $1",
      [id],
    );
    await writeAudit(db, actorOf(admin), { action: "candidate.requeued", entityType: "candidate", entityId: id, details: { from: c.status } });
  });
}

/**
 * Articles the AI has not analysed yet that only the automatic analysis has
 * sorted ("De analizat", "Semnale slabe", "Probabil irelevante"). Articles an
 * editor has marked (verification, saved) or decided on are left alone.
 */

export async function aiReanalysisCount(): Promise<number> {
  const { rows } = await getPool().query<{ n: string }>(`select count(*) as n from femicid.candidate_articles where ${AI_REANALYSIS_WHERE}`);
  return Number(rows[0]?.n ?? 0);
}

/**
 * Queues those articles again so the AI analyses them, behind new reports
 * (low priority). Returns how many were queued.
 */
export async function requeueAllForAi(admin: AdminUser): Promise<number> {
  return withTransaction(async (db) => {
    const { rowCount } = await db.query(
      `update femicid.candidate_articles
          set status = 'queued', priority = 1, attempts = 0, next_attempt_at = null, locked_until = null, last_error = null
        where ${AI_REANALYSIS_WHERE}`,
    );
    const count = rowCount ?? 0;
    if (count) await writeAudit(db, actorOf(admin), { action: "candidate.bulk_requeued", entityType: "ingestion", details: { count, reason: "ai" } });
    return count;
  });
}

// ---------------------------------------------------------------------------
// Manual import
// ---------------------------------------------------------------------------

export type ImportOutcome =
  | { kind: "created"; candidateId: string; run: RunSummary | null }
  | { kind: "existing_candidate"; candidateId: string }
  | { kind: "existing_article"; caseId: string | null };

async function findExisting(url: string): Promise<ImportOutcome | null> {
  const db = getPool();
  const { rows: articles } = await db.query<{ case_id: string | null }>(
    "select ca.case_id from femicid.articles a left join femicid.case_articles ca on ca.article_id = a.id where a.url = $1 limit 1",
    [url],
  );
  if (articles[0]) return { kind: "existing_article", caseId: articles[0].case_id };
  const { rows: candidates } = await db.query<{ id: string }>("select id from femicid.candidate_articles where url = $1", [url]);
  if (candidates[0]) return { kind: "existing_candidate", candidateId: candidates[0].id };
  return null;
}

/**
 * An address the AI rejected under older rules, imported by hand: it is queued
 * for a new analysis (once per methodology version). An article an editor
 * rejected stays rejected. Returns its id, or null when there is no such one.
 */
async function requeueRejectedByAi(db: pg.PoolClient, admin: AdminUser, url: string, origin: "manual" | "batch"): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(
    `update femicid.candidate_articles
        set status = 'queued', origin = $2, priority = 0, attempts = 0, next_attempt_at = null, locked_until = null, last_error = null,
            rejection_reason = null, reviewed_at = null
      where url = $1 and status = 'rejected' and reviewed_by is null and methodology_version is distinct from $3
      returning id`,
    [url, origin, METHODOLOGY_VERSION],
  );
  if (!rows[0]) return null;
  await writeAudit(db, actorOf(admin), { action: "candidate.requeued", entityType: "candidate", entityId: rows[0].id, details: { from: "rejected", url } });
  return rows[0].id;
}

/** Imports one article URL and analyses it right away (if no sync is running). */
export async function importUrl(admin: AdminUser, raw: string): Promise<ImportOutcome> {
  const normalized = normalizeArticleUrl(raw);
  if (!normalized.ok) throw new AdminError(normalized.error, "url");
  const existing = await findExisting(normalized.url);
  if (existing?.kind === "existing_article") return existing;

  const candidateId = await withTransaction(async (db) => {
    if (existing) return requeueRejectedByAi(db, admin, normalized.url, "manual");
    const { rows } = await db.query<{ id: string }>(
      `insert into femicid.candidate_articles (origin, url, title, created_by) values ('manual', $1, $2, $3)
       on conflict (url) do nothing returning id`,
      [normalized.url, placeholderTitle(normalized.url), admin.userId],
    );
    if (!rows[0]) return null;
    await writeAudit(db, actorOf(admin), {
      action: "candidate.imported",
      entityType: "candidate",
      entityId: rows[0].id,
      details: { url: normalized.url },
    });
    return rows[0].id;
  });
  if (!candidateId) return (await findExisting(normalized.url)) ?? { kind: "existing_article", caseId: null };

  const run = await runSync({ trigger: "import", triggeredBy: admin.userId, candidateIds: [candidateId] });
  return { kind: "created", candidateId, run: run.status === "skipped" ? null : run };
}

export const MAX_BATCH = 100;

export interface BatchResult {
  queued: number;
  duplicates: number;
  invalid: { line: string; error: string }[];
}

/** The different valid addresses in a pasted text, one per line. */
function parseAddresses(text: string): { urls: string[]; repeated: number; invalid: BatchResult["invalid"] } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) throw new AdminError("Introduceți cel puțin o adresă.", "urls");
  if (lines.length > MAX_BATCH) throw new AdminError(`Cel mult ${MAX_BATCH} de adrese o dată.`, "urls");

  const urls = new Set<string>();
  const invalid: BatchResult["invalid"] = [];
  let repeated = 0;
  for (const line of lines) {
    const n = normalizeArticleUrl(line);
    if (!n.ok) invalid.push({ line: line.slice(0, 200), error: n.error });
    else if (urls.has(n.url)) repeated++;
    else urls.add(n.url);
  }
  return { urls: [...urls], repeated, invalid };
}

/** Queues up to MAX_BATCH URLs (one per line) for the next synchronization. */
export async function importBatch(admin: AdminUser, text: string): Promise<BatchResult> {
  const { urls, repeated, invalid } = parseAddresses(text);
  const result: BatchResult = { queued: 0, duplicates: repeated, invalid };
  await withTransaction(async (db) => {
    const ids: string[] = [];
    for (const url of urls) {
      const { rowCount: known } = await db.query(
        "select 1 from femicid.articles where url = $1 union all select 1 from femicid.candidate_articles where url = $1 limit 1",
        [url],
      );
      if (known) {
        const again = await requeueRejectedByAi(db, admin, url, "batch");
        if (again) ids.push(again);
        else result.duplicates++;
        continue;
      }
      const { rows } = await db.query<{ id: string }>(
        `insert into femicid.candidate_articles (origin, url, title, created_by) values ('batch', $1, $2, $3)
         on conflict (url) do nothing returning id`,
        [url, placeholderTitle(url), admin.userId],
      );
      if (rows[0]) ids.push(rows[0].id);
      else result.duplicates++;
    }
    result.queued = ids.length;
    await writeAudit(db, actorOf(admin), {
      action: "candidate.batch_imported",
      entityType: "candidate",
      details: { queued: ids.length, duplicates: result.duplicates, invalid: result.invalid.length },
    });
  });
  return result;
}

export interface ListedResult {
  /** Cases that were already on the site. */
  published: number;
  /** Cases put on the site now (the AI or an administrator had withdrawn them). */
  restored: number;
  /** Articles to analyse and publish at the next synchronization. */
  queued: number;
  refused: { url: string; error: string }[];
  invalid: BatchResult["invalid"];
}

/**
 * Articles about cases on the list of Stop Femicidelor: all of these are on the
 * site, whatever the AI decided (owner's choice, 31 December 2026). A recorded
 * case is put on the site at once; any other article is analysed at the next
 * synchronization, for its facts and for duplicates, and its case is published.
 */
export async function importListed(admin: AdminUser, text: string): Promise<ListedResult> {
  const { urls, invalid } = parseAddresses(text);
  const result: ListedResult = { published: 0, restored: 0, queued: 0, refused: [], invalid };
  for (const url of urls) {
    const { rows } = await getPool().query<{ case_id: string }>(
      `select c.id as case_id
         from femicid.articles a
         join femicid.case_articles ca on ca.article_id = a.id
         join femicid.cases c on c.id = ca.case_id
        where a.url = $1
        order by (c.workflow_status = 'published') desc
        limit 1`,
      [url],
    );
    if (!rows[0]) {
      await queueListed(admin, url);
      result.queued++;
      continue;
    }
    try {
      if (await publishListedCase(admin, rows[0].case_id, url)) result.restored++;
      else result.published++;
    } catch (error) {
      if (!(error instanceof AdminError)) throw error;
      result.refused.push({ url, error: error.message });
    }
  }
  await writeAudit(getPool(), actorOf(admin), {
    action: "candidate.batch_imported",
    entityType: "candidate",
    details: { listed: true, published: result.published, restored: result.restored, queued: result.queued, refused: result.refused.length, invalid: invalid.length },
  });
  return result;
}

/** Queues the article, also when it was rejected before; the pipeline finds the mark in the audit log. */
async function queueListed(admin: AdminUser, url: string): Promise<void> {
  await withTransaction(async (db) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into femicid.candidate_articles as c (origin, url, title, created_by) values ('batch', $1, $2, $3)
       on conflict (url) do update
         set status = 'queued', origin = 'batch', priority = 0, attempts = 0, next_attempt_at = null, last_error = null,
             locked_until = case when c.status = 'queued' then c.locked_until end,
             rejection_reason = null, reviewed_by = null, reviewed_at = null
       returning id`,
      [url, placeholderTitle(url), admin.userId],
    );
    await writeAudit(db, actorOf(admin), { action: "candidate.listed", entityType: "candidate", entityId: rows[0].id, details: { url } });
  });
}
