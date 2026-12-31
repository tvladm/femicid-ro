import "server-only";
import type pg from "pg";
import { actorLabel, OWNER_REQUEST_ACTOR, type Actor, type AdminUser } from "@/lib/auth/types";
import { getPool, withTransaction, type Queryable } from "@/lib/db/pool";
import { headlineOf, type Headline } from "@/lib/formatting/headline";
import type { CountyCode } from "@/lib/geography/counties";
import type { DatePrecision } from "@/types/case";
import { writeAudit, type AuditActor } from "./audit";
import { compareSources, isMoreTrusted } from "@/lib/ingestion/source-ranking";
import { AdminError } from "./errors";

export { AdminError };
import type { ArticleFields, CaseFields, ClassificationStatus, WorkflowStatus } from "./validation";
import { auditSnapshot, diffFields, transitionError, TRANSITIONS, type WorkflowAction } from "./workflow";

/**
 * Data layer of the administration area. Callers (Server Actions and admin
 * pages) must have authorized the administrator with requireAdmin() first.
 *
 * Every mutation runs in one transaction together with its audit entry,
 * locks the case row (SELECT … FOR UPDATE) and increments `version`, so
 * concurrent edits are detected instead of silently overwritten.
 */

export interface MutationResult {
  caseId: string;
  /** Whether anything visible on the public site changed. */
  publicChanged: boolean;
}

const STALE = "Cazul a fost modificat între timp (de dumneavoastră în altă fereastră sau de alt administrator). Reîncărcați pagina și reluați modificarea.";

function actorOf(admin: Actor): AuditActor {
  return { userId: admin.userId, label: actorLabel(admin) };
}

export function requireIndependentApproval(): boolean {
  return process.env.FEMICID_REQUIRE_INDEPENDENT_APPROVAL === "true";
}

async function touchPublicData(db: Queryable) {
  await db.query("update femicid.dataset_settings set public_data_changed_at = now()");
}

export interface CaseRow {
  id: string;
  workflow_status: WorkflowStatus;
  classification_status: ClassificationStatus;
  merged_into_id: string | null;
  incident_date: string | null;
  incident_date_precision: DatePrecision | null;
  county_code: string | null;
  locality: string | null;
  area_type: "urban" | "rural" | null;
  victim_count: number | null;
  perpetrator_relationship: CaseFields["perpetratorRelationship"];
  previous_violence_reported: boolean | null;
  protection_order_issued: boolean | null;
  previous_threats_documented: boolean | null;
  display_title: string | null;
  primary_article_id: string | null;
  review_requested_by: string | null;
  internal_notes: string | null;
  version: number;
  created_at: Date;
  updated_at: Date;
  published_at: Date | null;
}

async function lockCase(db: pg.PoolClient, id: string): Promise<CaseRow> {
  const { rows } = await db.query<CaseRow>("select * from femicid.cases where id = $1 for update", [id]);
  if (!rows[0]) throw new AdminError("Cazul nu există sau a fost șters.");
  return rows[0];
}

async function victimAges(db: Queryable, caseId: string): Promise<(number | null)[]> {
  const { rows } = await db.query<{ age: number | null }>(
    "select age from femicid.victims where case_id = $1 order by position",
    [caseId],
  );
  return rows.map((r) => r.age);
}

function fieldsOf(row: CaseRow, ages: (number | null)[]): CaseFields {
  return {
    displayTitle: row.display_title,
    incidentDate: row.incident_date,
    incidentDatePrecision: row.incident_date_precision,
    countyCode: row.county_code,
    locality: row.locality,
    areaType: row.area_type,
    victimCount: row.victim_count,
    victimAges: ages,
    perpetratorRelationship: row.perpetrator_relationship,
    previousViolenceReported: row.previous_violence_reported,
    protectionOrderIssued: row.protection_order_issued,
    previousThreatsDocumented: row.previous_threats_documented,
    classificationStatus: row.classification_status,
    internalNotes: row.internal_notes,
  };
}

async function replaceVictims(db: Queryable, caseId: string, ages: (number | null)[]) {
  await db.query("delete from femicid.victims where case_id = $1", [caseId]);
  for (const [i, age] of ages.entries()) {
    await db.query("insert into femicid.victims (case_id, position, age) values ($1, $2, $3)", [caseId, i + 1, age]);
  }
}

async function bumpVersion(db: Queryable, caseId: string, admin: Actor) {
  await db.query("update femicid.cases set version = version + 1, updated_by = $2 where id = $1", [caseId, admin.userId]);
}

/** Throws when the URL already belongs to an article (any case). */
async function assertUrlAvailable(db: Queryable, url: string, exceptArticleId?: string) {
  const { rows } = await db.query<{ id: string; case_id: string | null }>(
    `select a.id, ca.case_id from femicid.articles a
       left join femicid.case_articles ca on ca.article_id = a.id
      where a.url = $1 and ($2::uuid is null or a.id <> $2::uuid) limit 1`,
    [url, exceptArticleId ?? null],
  );
  if (rows[0]) {
    throw new AdminError(
      "Acest articol este deja înregistrat la un caz. Dacă descrie același incident, deschideți cazul respectiv sau uniți cazurile.",
      "url",
      rows[0].case_id ?? undefined,
    );
  }
}

async function insertArticle(db: Queryable, caseId: string, article: ArticleFields, admin: Actor): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into femicid.articles (url, title, publication_name, published_on, created_by, updated_by)
     values ($1, $2, $3, $4, $5, $5) returning id`,
    [article.url, article.title, article.publicationName, article.publishedOn, admin.userId],
  );
  await db.query("insert into femicid.case_articles (case_id, article_id, added_by) values ($1, $2, $3)", [
    caseId,
    rows[0].id,
    admin.userId,
  ]);
  return rows[0].id;
}

const CASE_VALUES = (f: CaseFields) => [
  f.displayTitle,
  f.incidentDate,
  f.incidentDatePrecision,
  f.countyCode,
  f.locality,
  f.areaType,
  f.victimCount,
  f.perpetratorRelationship,
  f.previousViolenceReported,
  f.protectionOrderIssued,
  f.previousThreatsDocumented,
  f.classificationStatus,
  f.internalNotes,
];

export async function createCase(admin: AdminUser, fields: CaseFields, article: ArticleFields): Promise<MutationResult> {
  return withTransaction((db) => createCaseIn(db, admin, fields, article));
}

/** createCase inside an existing transaction (used when approving a candidate article). */
export async function createCaseIn(
  db: pg.PoolClient,
  admin: Actor,
  fields: CaseFields,
  article: ArticleFields,
  auditDetails: Record<string, unknown> = {},
): Promise<MutationResult> {
  {
    await assertUrlAvailable(db, article.url);
    const { rows } = await db.query<{ id: string }>(
      `insert into femicid.cases (
         display_title, incident_date, incident_date_precision, county_code, locality, area_type, victim_count,
         perpetrator_relationship, previous_violence_reported, protection_order_issued, previous_threats_documented,
         classification_status, internal_notes, created_by, updated_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14)
       returning id`,
      [...CASE_VALUES(fields), admin.userId],
    );
    const caseId = rows[0].id;
    await replaceVictims(db, caseId, fields.victimAges);
    const articleId = await insertArticle(db, caseId, article, admin);
    await db.query("update femicid.cases set primary_article_id = $2 where id = $1", [caseId, articleId]);

    await writeAudit(db, actorOf(admin), {
      action: "case.created",
      entityType: "case",
      entityId: caseId,
      caseId,
      details: { fields: auditSnapshot(fields), primaryArticle: { id: articleId, ...article }, ...auditDetails },
    });
    return { caseId, publicChanged: false };
  }
}

export async function updateCase(admin: AdminUser, caseId: string, version: number, fields: CaseFields): Promise<MutationResult> {
  return withTransaction(async (db) => {
    const row = await lockCase(db, caseId);
    if (row.version !== version) throw new AdminError(STALE);
    if (row.workflow_status === "merged") throw new AdminError("Un caz unit cu alt caz nu mai poate fi modificat.");
    if (row.workflow_status === "published" && fields.classificationStatus !== "meets_criteria") {
      throw new AdminError(
        "Un caz publicat trebuie să îndeplinească criteriile publicate. Retrageți-l mai întâi de pe site, apoi schimbați clasificarea.",
        "classificationStatus",
      );
    }
    const before = fieldsOf(row, await victimAges(db, caseId));
    const changes = diffFields({ ...before }, { ...fields });
    if (Object.keys(changes).length === 0) return { caseId, publicChanged: false };

    await db.query(
      `update femicid.cases set
         display_title = $2, incident_date = $3, incident_date_precision = $4, county_code = $5, locality = $6,
         area_type = $7, victim_count = $8, perpetrator_relationship = $9, previous_violence_reported = $10,
         protection_order_issued = $11, previous_threats_documented = $12, classification_status = $13,
         internal_notes = $14, version = version + 1, updated_by = $15
       where id = $1`,
      [caseId, ...CASE_VALUES(fields), admin.userId],
    );
    if (changes.victimAges || changes.victimCount) await replaceVictims(db, caseId, fields.victimAges);

    const published = row.workflow_status === "published";
    if (published) await touchPublicData(db);
    await writeAudit(db, actorOf(admin), {
      action: "case.updated",
      entityType: "case",
      entityId: caseId,
      caseId,
      details: { changes, whilePublished: published },
    });
    return { caseId, publicChanged: published };
  });
}

export async function addArticle(admin: AdminUser, caseId: string, article: ArticleFields, makePrimary: boolean): Promise<MutationResult> {
  return withTransaction((db) => addArticleIn(db, admin, caseId, article, makePrimary));
}

/** addArticle inside an existing transaction (used when associating a candidate article). */
export async function addArticleIn(
  db: pg.PoolClient,
  admin: Actor,
  caseId: string,
  article: ArticleFields,
  makePrimary: boolean,
  auditDetails: Record<string, unknown> = {},
): Promise<MutationResult> {
  {
    const row = await lockCase(db, caseId);
    if (row.workflow_status === "merged") throw new AdminError("Un caz unit cu alt caz nu mai poate fi modificat.");
    await assertUrlAvailable(db, article.url);
    const articleId = await insertArticle(db, caseId, article, admin);
    const primary = makePrimary || !row.primary_article_id;
    if (primary) await db.query("update femicid.cases set primary_article_id = $2 where id = $1", [caseId, articleId]);
    await bumpVersion(db, caseId, admin);

    const published = row.workflow_status === "published";
    if (published) await touchPublicData(db);
    await writeAudit(db, actorOf(admin), {
      action: "article.added",
      entityType: "article",
      entityId: articleId,
      caseId,
      details: { article, primary, ...auditDetails },
    });
    return { caseId, publicChanged: published };
  }
}

async function assertLinked(db: Queryable, caseId: string, articleId: string) {
  const { rowCount } = await db.query("select 1 from femicid.case_articles where case_id = $1 and article_id = $2", [caseId, articleId]);
  if (!rowCount) throw new AdminError("Sursa nu aparține acestui caz.");
}

export async function updateArticle(admin: AdminUser, caseId: string, articleId: string, article: ArticleFields): Promise<MutationResult> {
  return withTransaction(async (db) => {
    const row = await lockCase(db, caseId);
    await assertLinked(db, caseId, articleId);
    await assertUrlAvailable(db, article.url, articleId);
    const { rows } = await db.query<{ url: string; title: string; publication_name: string; published_on: string }>(
      "select url, title, publication_name, published_on from femicid.articles where id = $1 for update",
      [articleId],
    );
    const before = { url: rows[0].url, title: rows[0].title, publicationName: rows[0].publication_name, publishedOn: rows[0].published_on };
    const changes = diffFields(before, { ...article });
    if (Object.keys(changes).length === 0) return { caseId, publicChanged: false };

    await db.query(
      "update femicid.articles set url = $2, title = $3, publication_name = $4, published_on = $5, updated_by = $6 where id = $1",
      [articleId, article.url, article.title, article.publicationName, article.publishedOn, admin.userId],
    );
    await bumpVersion(db, caseId, admin);
    const published = row.workflow_status === "published";
    if (published) await touchPublicData(db);
    await writeAudit(db, actorOf(admin), { action: "article.updated", entityType: "article", entityId: articleId, caseId, details: { changes } });
    return { caseId, publicChanged: published };
  });
}

export async function removeArticle(admin: AdminUser, caseId: string, articleId: string): Promise<MutationResult> {
  return withTransaction(async (db) => {
    const row = await lockCase(db, caseId);
    await assertLinked(db, caseId, articleId);
    const { rows: links } = await db.query<{ article_id: string }>("select article_id from femicid.case_articles where case_id = $1", [caseId]);
    const published = row.workflow_status === "published";
    if (row.primary_article_id === articleId) {
      if (links.length > 1) throw new AdminError("Aceasta este sursa principală. Alegeți mai întâi altă sursă principală.");
      if (published) throw new AdminError("Un caz publicat trebuie să aibă cel puțin o sursă. Retrageți cazul înainte de a elimina ultima sursă.");
      await db.query("update femicid.cases set primary_article_id = null where id = $1", [caseId]);
    }
    const { rows: article } = await db.query("select url, title, publication_name, published_on from femicid.articles where id = $1", [articleId]);
    await db.query("delete from femicid.case_articles where case_id = $1 and article_id = $2", [caseId, articleId]);
    await db.query(
      "delete from femicid.articles a where a.id = $1 and not exists (select 1 from femicid.case_articles ca where ca.article_id = a.id)",
      [articleId],
    );
    await bumpVersion(db, caseId, admin);
    if (published) await touchPublicData(db);
    await writeAudit(db, actorOf(admin), { action: "article.removed", entityType: "article", entityId: articleId, caseId, details: { article: article[0] } });
    return { caseId, publicChanged: published };
  });
}

export async function setPrimaryArticle(admin: AdminUser, caseId: string, articleId: string): Promise<MutationResult> {
  return withTransaction(async (db) => setPrimaryArticleIn(db, admin, await lockCase(db, caseId), articleId));
}

/** Makes a linked article the case's primary one; the case row must already be locked. */
export async function setPrimaryArticleIn(
  db: pg.PoolClient,
  admin: Actor,
  row: { id: string; workflow_status: WorkflowStatus; primary_article_id: string | null },
  articleId: string,
  context: Record<string, unknown> = {},
): Promise<MutationResult> {
  const caseId = row.id;
  if (row.workflow_status === "merged") throw new AdminError("Un caz unit cu alt caz nu mai poate fi modificat.");
  await assertLinked(db, caseId, articleId);
  if (row.primary_article_id === articleId) return { caseId, publicChanged: false };
  await db.query("update femicid.cases set primary_article_id = $2 where id = $1", [caseId, articleId]);
  await bumpVersion(db, caseId, admin);
  const published = row.workflow_status === "published";
  if (published) await touchPublicData(db);
  await writeAudit(db, actorOf(admin), {
    action: "case.primary_article_changed",
    entityType: "case",
    entityId: caseId,
    caseId,
    details: { changes: { primaryArticleId: { from: row.primary_article_id, to: articleId } }, ...context },
  });
  return { caseId, publicChanged: published };
}

/** Sets the county of a case that has none; the case row must already be locked. */
export async function setCountyIn(db: pg.PoolClient, admin: Actor, row: CaseRow, county: CountyCode, context: Record<string, unknown>): Promise<MutationResult> {
  await db.query("update femicid.cases set county_code = $2 where id = $1 and county_code is null", [row.id, county]);
  await bumpVersion(db, row.id, admin);
  const published = row.workflow_status === "published";
  if (published) await touchPublicData(db);
  await writeAudit(db, actorOf(admin), {
    action: "case.updated",
    entityType: "case",
    entityId: row.id,
    caseId: row.id,
    details: { changes: { countyCode: { from: null, to: county } }, whilePublished: published, ...context },
  });
  return { caseId: row.id, publicChanged: published };
}

export interface RankedArticle {
  id: string;
  caseId: string;
  url: string;
  title: string;
  publishedOn: string | null;
  provisional: boolean;
}

/** The articles of the given cases, most trusted publication first (source-ranking.ts). */
export async function rankedArticlesOf(db: Queryable, caseIds: string[]): Promise<RankedArticle[]> {
  const { rows } = await db.query<{ id: string; case_id: string; url: string; title: string; published_on: string | null; provisional: boolean }>(
    `select a.id, ca.case_id, a.url, a.title, a.published_on::text as published_on,
            exists (select 1 from femicid.candidate_articles k where k.url = a.url and k.provisional_title) as provisional
       from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id
      where ca.case_id = any($1::uuid[])`,
    [caseIds],
  );
  return rows
    .map((r) => ({ id: r.id, caseId: r.case_id, url: r.url, title: r.title, publishedOn: r.published_on, provisional: r.provisional }))
    .sort(compareSources);
}

/** The article that should replace the case's primary one, given its articles in ranked order; null to keep it. */
export function betterPrimary(ranked: RankedArticle[], currentId: string | null): RankedArticle | null {
  const best = ranked[0];
  if (!best || best.id === currentId) return null;
  const current = ranked.find((a) => a.id === currentId);
  return !current || isMoreTrusted(best, current) ? best : null;
}

/**
 * The cases whose current primary article somebody chose: an administrator, or
 * the AI when it merged duplicates. The ranking of publications does not undo it.
 */
export async function chosenPrimaries(db: Queryable, caseIds: string[]): Promise<Map<string, "admin" | "ai">> {
  const { rows } = await db.query<{ case_id: string; by_admin: boolean }>(
    `select c.id as case_id, bool_or(l.actor_id is not null) as by_admin
       from femicid.cases c join femicid.audit_logs l on l.case_id = c.id
      where c.id = any($1::uuid[]) and c.primary_article_id is not null
        and ((l.action = 'case.source_chosen' and l.details->>'articleId' = c.primary_article_id::text)
          or (l.action = 'case.primary_article_changed' and l.actor_id is not null and not (l.details ? 'rule')
              and l.details #>> '{changes,primaryArticleId,to}' = c.primary_article_id::text))
      group by c.id`,
    [caseIds],
  );
  return new Map(rows.map((r) => [r.case_id, r.by_admin ? "admin" : "ai"]));
}

/**
 * A case shows one publication (owner's choice, 25 December 2026): makes the
 * article of the most trusted publication (SOURCE_RANKING) its primary,
 * public one, unless the current one is trusted as much or was chosen
 * (chosenPrimaries). The case row must already be locked. True when it
 * changed.
 */
export async function rankPrimaryArticleIn(
  db: pg.PoolClient,
  admin: Actor,
  row: { id: string; workflow_status: WorkflowStatus; primary_article_id: string | null },
  context: Record<string, unknown> = {},
): Promise<boolean> {
  const best = betterPrimary(await rankedArticlesOf(db, [row.id]), row.primary_article_id);
  if (!best || (await chosenPrimaries(db, [row.id])).size) return false;
  await setPrimaryArticleIn(db, admin, row, best.id, { rule: "source_ranking", ...context });
  return true;
}

/** Locks a case row for the rest of the caller's transaction (null when it does not exist). */
export async function lockCaseIn(db: pg.PoolClient, id: string): Promise<CaseRow | null> {
  return lockCase(db, id).catch(() => null);
}

const TRANSITION_AUDIT: Record<WorkflowAction, string> = {
  submit: "case.submitted_for_review",
  publish: "case.published",
  return_to_draft: "case.returned_to_draft",
  unpublish: "case.unpublished",
  republish: "case.republished",
};

export async function transitionCase(
  admin: AdminUser,
  caseId: string,
  version: number,
  action: WorkflowAction,
  reason: string | null,
): Promise<MutationResult> {
  return withTransaction((db) => transitionCaseIn(db, admin, caseId, version, action, reason));
}

/** Same as transitionCase, inside the caller's transaction (version null: no check). */
export async function transitionCaseIn(
  db: pg.PoolClient,
  admin: Actor,
  caseId: string,
  version: number | null,
  action: WorkflowAction,
  reason: string | null,
): Promise<MutationResult> {
  {
    const row = await lockCase(db, caseId);
    if (version !== null && row.version !== version) throw new AdminError(STALE);
    const { rows: counts } = await db.query<{ articles: string; victims: string }>(
      `select (select count(*) from femicid.case_articles where case_id = $1) as articles,
              (select count(*) from femicid.victims where case_id = $1) as victims`,
      [caseId],
    );
    const error = transitionError(
      action,
      row.workflow_status,
      {
        classificationStatus: row.classification_status,
        primaryArticleId: row.primary_article_id,
        articleCount: Number(counts[0].articles),
        victimCount: row.victim_count,
        victimRows: Number(counts[0].victims),
      },
      { actorId: admin.userId, reviewRequestedBy: row.review_requested_by, requireIndependentApproval: requireIndependentApproval() },
      reason,
    );
    if (error) throw new AdminError(error);

    const to = TRANSITIONS[action].to;
    await db.query(
      `update femicid.cases set
         workflow_status = $2,
         published_at = case when $2 = 'published' then coalesce(published_at, now()) else published_at end,
         review_requested_by = case when $3 then $4::uuid when $2 = 'draft' then null else review_requested_by end,
         version = version + 1, updated_by = $4
       where id = $1`,
      [caseId, to, action === "submit", admin.userId],
    );
    const publicChanged = row.workflow_status === "published" || to === "published";
    if (publicChanged) await touchPublicData(db);
    await writeAudit(db, actorOf(admin), {
      action: TRANSITION_AUDIT[action],
      entityType: "case",
      entityId: caseId,
      caseId,
      details: { from: row.workflow_status, to, ...(reason ? { reason } : {}) },
    });
    return { caseId, publicChanged };
  }
}

/** Takes a published case off the site because it does not meet the published definition; the row must already be locked. */
export async function withdrawByDefinitionIn(
  db: pg.PoolClient,
  admin: Actor,
  row: CaseRow,
  classification: "excluded" | "insufficient_information",
  reason: string,
): Promise<MutationResult> {
  const result = await transitionCaseIn(db, admin, row.id, null, "unpublish", reason);
  await setClassificationIn(db, admin, row, classification);
  return result;
}

async function setClassificationIn(
  db: pg.PoolClient,
  admin: Actor,
  row: Pick<CaseRow, "id" | "classification_status">,
  to: ClassificationStatus,
  method: "definition_check" | "listed" = "definition_check",
) {
  if (row.classification_status === to) return;
  await db.query("update femicid.cases set classification_status = $2 where id = $1", [row.id, to]);
  await writeAudit(db, actorOf(admin), {
    action: "case.updated",
    entityType: "case",
    entityId: row.id,
    caseId: row.id,
    details: { changes: { classificationStatus: { from: row.classification_status, to } }, method },
  });
}

/**
 * Puts back a case the AI itself took off the site, when a later report of the
 * same incident shows that it is a femicide. A case an administrator withdrew
 * stays withdrawn.
 */
export async function restoreIfWithdrawnByAi(admin: Actor, caseId: string): Promise<boolean> {
  return withTransaction(async (db) => {
    const row = await lockCaseIn(db, caseId);
    if (!row || row.workflow_status !== "unpublished") return false;
    const { rows } = await db.query<{ by_ai: boolean }>(
      "select actor_id is null and actor_label <> $2 as by_ai from femicid.audit_logs where case_id = $1 and action = 'case.unpublished' order by id desc limit 1",
      [caseId, actorLabel(OWNER_REQUEST_ACTOR)],
    );
    if (!rows[0]?.by_ai) return false;
    await setClassificationIn(db, admin, row, "meets_criteria");
    await transitionCaseIn(db, admin, caseId, null, "republish", "Un articol ulterior arată că incidentul corespunde definiției.");
    return true;
  });
}

const STEPS_TO_SITE: Record<WorkflowStatus, WorkflowAction[]> = {
  draft: ["submit", "publish"],
  in_review: ["publish"],
  unpublished: ["republish"],
  published: [],
  merged: [],
};

/**
 * Puts a case counted by Stop Femicidelor on the site, whatever its status, and
 * marks it, so that the definition check leaves it there (owner's choice, 31
 * December 2026). False when it was already published.
 */
export async function publishListedCase(admin: Actor, caseId: string, url: string): Promise<boolean> {
  return withTransaction(async (db) => {
    const row = await lockCase(db, caseId);
    const steps = STEPS_TO_SITE[row.workflow_status];
    if (steps.length) await setClassificationIn(db, admin, row, "meets_criteria", "listed");
    for (const step of steps) await transitionCaseIn(db, admin, caseId, null, step, "Cazul este pe lista Stop Femicidelor.");
    const { rowCount: marked } = await db.query("select 1 from femicid.audit_logs where case_id = $1 and action = 'case.listed' limit 1", [caseId]);
    if (!marked) await writeAudit(db, actorOf(admin), { action: "case.listed", entityType: "case", entityId: caseId, caseId, details: { url } });
    return steps.length > 0;
  });
}

/** Keeps only the women and girls killed among a case's victims; the row must already be locked. False when an administrator set them. */
export async function reduceVictimsIn(db: pg.PoolClient, admin: Actor, row: CaseRow, ages: (number | null)[]): Promise<boolean> {
  if (!ages.length || row.victim_count === null || ages.length >= row.victim_count) return false;
  const { rowCount: decided } = await db.query(
    `select 1 from femicid.audit_logs where case_id = $1 and action = 'case.updated' and actor_id is not null
        and (details->'changes' ? 'victimCount' or details->'changes' ? 'victimAges') limit 1`,
    [row.id],
  );
  if (decided) return false;
  const before = await victimAges(db, row.id);
  await db.query("update femicid.cases set victim_count = $2 where id = $1", [row.id, ages.length]);
  await replaceVictims(db, row.id, ages);
  await bumpVersion(db, row.id, admin);
  if (row.workflow_status === "published") await touchPublicData(db);
  await writeAudit(db, actorOf(admin), {
    action: "case.updated",
    entityType: "case",
    entityId: row.id,
    caseId: row.id,
    details: { changes: { victimCount: { from: row.victim_count, to: ages.length }, victimAges: { from: before, to: ages } }, method: "definition_check" },
  });
  return true;
}

/**
 * Merges a duplicate (source) into another case (target): the source's
 * articles move to the target and the source becomes "merged". Victim and
 * incident details stay on each case; reconcile the target's fields by hand.
 */
export async function mergeCase(admin: AdminUser, sourceId: string, version: number, targetId: string): Promise<MutationResult> {
  if (sourceId === targetId) throw new AdminError("Alegeți un alt caz.", "targetId");
  return withTransaction(async (db) => {
    // Lock both rows in a stable order to avoid deadlocks.
    const [firstId, secondId] = [sourceId, targetId].sort();
    const first = await lockCase(db, firstId).catch(() => null);
    const second = await lockCase(db, secondId).catch(() => null);
    const source = firstId === sourceId ? first : second;
    const target = firstId === targetId ? first : second;
    if (!source) throw new AdminError("Cazul nu există sau a fost șters.");
    if (!target) throw new AdminError("Cazul țintă nu există. Verificați identificatorul.", "targetId");
    if (source.version !== version) throw new AdminError(STALE);
    return mergeLockedCases(db, admin, source, target);
  });
}

/**
 * Merges one case into another inside the caller's transaction. Both rows
 * must already be locked (`for update`). The source becomes "merged" and its
 * articles move to the target.
 */
export async function mergeLockedCases(
  db: pg.PoolClient,
  admin: Actor,
  source: { id: string; workflow_status: WorkflowStatus },
  target: { id: string; workflow_status: WorkflowStatus; primary_article_id: string | null },
  context: Record<string, unknown> = {},
): Promise<MutationResult> {
  const sourceId = source.id;
  const targetId = target.id;
  if (source.workflow_status === "merged") throw new AdminError("Cazul este deja unit cu alt caz.");
  if (target.workflow_status === "merged") throw new AdminError("Cazul țintă este el însuși unit cu alt caz. Alegeți cazul final.", "targetId");

  const { rows: moved } = await db.query<{ article_id: string }>(
    "select article_id from femicid.case_articles where case_id = $1 order by added_at",
    [sourceId],
  );
  await db.query(
    "update femicid.cases set primary_article_id = null, workflow_status = 'merged', merged_into_id = $2, version = version + 1, updated_by = $3 where id = $1",
    [sourceId, targetId, admin.userId],
  );
  for (const { article_id } of moved) {
    await db.query("delete from femicid.case_articles where case_id = $1 and article_id = $2", [sourceId, article_id]);
    await db.query(
      "insert into femicid.case_articles (case_id, article_id, added_by) values ($1, $2, $3) on conflict do nothing",
      [targetId, article_id, admin.userId],
    );
  }
  if (!target.primary_article_id && moved[0]) {
    await db.query("update femicid.cases set primary_article_id = $2 where id = $1", [targetId, moved[0].article_id]);
  }
  await bumpVersion(db, targetId, admin);

  const publicChanged = source.workflow_status === "published" || target.workflow_status === "published";
  if (publicChanged) await touchPublicData(db);
  const articleIds = moved.map((m) => m.article_id);
  await writeAudit(db, actorOf(admin), {
    action: "case.merged",
    entityType: "case",
    entityId: sourceId,
    caseId: sourceId,
    details: { into: targetId, previousStatus: source.workflow_status, movedArticles: articleIds, ...context },
  });
  await writeAudit(db, actorOf(admin), {
    action: "case.merge_received",
    entityType: "case",
    entityId: targetId,
    caseId: targetId,
    details: { from: sourceId, movedArticles: articleIds, ...context },
  });
  return { caseId: targetId, publicChanged };
}

const FILLED_COLUMNS = {
  countyCode: "county_code",
  locality: "locality",
  areaType: "area_type",
  incidentDate: "incident_date",
  incidentDatePrecision: "incident_date_precision",
  perpetratorRelationship: "perpetrator_relationship",
  previousViolenceReported: "previous_violence_reported",
  protectionOrderIssued: "protection_order_issued",
  previousThreatsDocumented: "previous_threats_documented",
} as const satisfies Record<string, keyof CaseRow>;

/** Undoes a merge (an administrator's button): see unmergeCaseIn. */
export async function unmergeCase(admin: AdminUser, caseId: string, version: number): Promise<MutationResult> {
  return withTransaction(async (db) => {
    const row = await lockCase(db, caseId);
    if (row.version !== version) throw new AdminError(STALE);
    return unmergeCaseIn(db, admin, row);
  });
}

/**
 * Undoes a merge: the case gets back the articles it had and its earlier
 * status, and the case that kept them loses the facts the duplicate check
 * copied from it (unless another merged case states the same). The row must
 * already be locked. The duplicate check never merges the two again.
 */
export async function unmergeCaseIn(db: pg.PoolClient, admin: Actor, source: CaseRow, context: Record<string, unknown> = {}): Promise<MutationResult> {
  if (source.workflow_status !== "merged") throw new AdminError("Cazul nu este unit cu alt caz.");
  const { rows: merges } = await db.query<{ id: string; previous: WorkflowStatus | null; into: string; articles: string[] | null }>(
    `select id::text as id, details->>'previousStatus' as previous, details->>'into' as into,
            (select array_agg(x) from jsonb_array_elements_text(details->'movedArticles') x) as articles
       from femicid.audit_logs where case_id = $1 and action = 'case.merged' order by femicid.audit_logs.id desc limit 1`,
    [source.id],
  );
  const merge = merges[0];
  if (!merge) throw new AdminError("Unirea nu apare în jurnal, deci nu poate fi desfăcută.");

  // The case that kept it may have been merged further since.
  let keeper = await lockCase(db, source.merged_into_id!);
  for (let depth = 0; keeper.merged_into_id && depth < 10; depth++) keeper = await lockCase(db, keeper.merged_into_id);
  const ranked = await rankedArticlesOf(db, [keeper.id]);
  const own = ranked.filter((a) => merge.articles?.includes(a.id));
  const rest = ranked.filter((a) => !own.includes(a));
  if (!own.length) throw new AdminError("Articolele acestui caz nu mai sunt la cazul cu care a fost unit, deci nu poate fi separat.");
  if (!rest.length) throw new AdminError("Cazul cu care a fost unit nu are alte articole, deci nu poate fi separat.");

  if (own.some((a) => a.id === keeper.primary_article_id)) await setPrimaryArticleIn(db, admin, keeper, rest[0].id, { rule: "unmerge", ...context });
  const ids = own.map((a) => a.id);
  await db.query("delete from femicid.case_articles where case_id = $1 and article_id = any($2::uuid[])", [keeper.id, ids]);
  await db.query(
    "insert into femicid.case_articles (case_id, article_id, added_by) select $1, x, $3 from unnest($2::uuid[]) x on conflict do nothing",
    [source.id, ids, admin.userId],
  );
  const restored = merge.previous && merge.previous !== "merged" ? merge.previous : "unpublished";
  const status = restored === "published" && source.classification_status !== "meets_criteria" ? "unpublished" : restored;
  await db.query(
    "update femicid.cases set merged_into_id = null, workflow_status = $2, primary_article_id = $3, version = version + 1, updated_by = $4 where id = $1",
    [source.id, status, own[0].id, admin.userId],
  );

  // The facts the keeper took in the same transaction as this merge.
  const { rows: filled } = await db.query<{ changes: Record<string, { from: unknown; to: unknown }> }>(
    `select f.details->'changes' as changes from femicid.audit_logs f join femicid.audit_logs m on m.id = $2 and m.occurred_at = f.occurred_at
      where f.case_id = $1 and f.action = 'case.updated' and f.details->>'method' = 'ai_duplicate_check'`,
    [keeper.id, merge.id],
  );
  const { rows: others } = await db.query<CaseRow>("select * from femicid.cases where merged_into_id = $1", [keeper.id]);
  const changes: Record<string, { from: unknown; to: null }> = {};
  for (const [field, change] of filled.flatMap((f) => Object.entries(f.changes))) {
    const column = FILLED_COLUMNS[field as keyof typeof FILLED_COLUMNS];
    if (!column || change.from !== null || keeper[column] !== change.to || source[column] !== change.to) continue;
    if (others.some((o) => o[column] === change.to)) continue;
    changes[field] = { from: change.to, to: null };
  }
  // A date and its precision go together.
  if (!changes.incidentDate !== !changes.incidentDatePrecision) {
    delete changes.incidentDate;
    delete changes.incidentDatePrecision;
  }
  const fields = Object.keys(changes) as (keyof typeof FILLED_COLUMNS)[];
  if (fields.length) {
    await db.query(`update femicid.cases set ${fields.map((f) => `${FILLED_COLUMNS[f]} = null`).join(", ")} where id = $1`, [keeper.id]);
    await writeAudit(db, actorOf(admin), { action: "case.updated", entityType: "case", entityId: keeper.id, caseId: keeper.id, details: { changes, ...context } });
  }
  await bumpVersion(db, keeper.id, admin);

  const publicChanged = status === "published" || keeper.workflow_status === "published";
  if (publicChanged) await touchPublicData(db);
  await writeAudit(db, actorOf(admin), {
    action: "case.unmerged",
    entityType: "case",
    entityId: source.id,
    caseId: source.id,
    details: { from: keeper.id, to: status, movedArticles: ids, ...context },
  });
  await writeAudit(db, actorOf(admin), {
    action: "case.merge_released",
    entityType: "case",
    entityId: keeper.id,
    caseId: keeper.id,
    details: { case: source.id, movedArticles: ids, ...context },
  });
  return { caseId: source.id, publicChanged };
}

/** Among the given cases, the pairs that were merged and then separated: they are different incidents. */
export async function separatedPairs(db: Queryable, caseIds: string[]): Promise<[string, string][]> {
  const { rows } = await db.query<{ a: string; b: string }>(
    `select distinct case_id::text as a, details->>'from' as b from femicid.audit_logs
      where action = 'case.unmerged' and case_id = any($1::uuid[]) and details->>'from' = any($1::text[])`,
    [caseIds],
  );
  return rows.map((r) => [r.a, r.b]);
}

/** Deletes a draft that was never published (a mistake); everything else is kept and unpublished instead. */
export async function deleteDraft(admin: AdminUser, caseId: string, version: number): Promise<void> {
  await withTransaction(async (db) => {
    const row = await lockCase(db, caseId);
    if (row.version !== version) throw new AdminError(STALE);
    if (row.workflow_status !== "draft" || row.published_at) {
      throw new AdminError("Doar ciornele care nu au fost niciodată publicate pot fi șterse. Retrageți cazul în loc să-l ștergeți.");
    }
    const { rowCount } = await db.query("select 1 from femicid.cases where merged_into_id = $1", [caseId]);
    if (rowCount) throw new AdminError("Alte cazuri au fost unite în acesta, deci nu poate fi șters.");
    const ages = await victimAges(db, caseId);
    const { rows: articles } = await db.query<{ id: string; url: string; title: string }>(
      `select a.id, a.url, a.title from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id where ca.case_id = $1`,
      [caseId],
    );
    await db.query("update femicid.cases set primary_article_id = null where id = $1", [caseId]);
    await db.query("delete from femicid.cases where id = $1", [caseId]);
    await db.query(
      "delete from femicid.articles a where a.id = any($1::uuid[]) and not exists (select 1 from femicid.case_articles ca where ca.article_id = a.id)",
      [articles.map((a) => a.id)],
    );
    await writeAudit(db, actorOf(admin), {
      action: "case.deleted",
      entityType: "case",
      entityId: caseId,
      caseId,
      details: { fields: auditSnapshot(fieldsOf(row, ages)), articles },
    });
  });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface AdminArticle {
  id: string;
  url: string;
  title: string;
  publicationName: string;
  publishedOn: string;
  isPrimary: boolean;
}

export interface AdminCaseDetail {
  id: string;
  title: string;
  workflowStatus: WorkflowStatus;
  mergedIntoId: string | null;
  fields: CaseFields;
  primaryArticleId: string | null;
  reviewRequestedBy: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
  articles: AdminArticle[];
  mergedFrom: { id: string; title: string }[];
}

export function titleOf(displayTitle: string | null, source: Headline | null | undefined): string {
  return displayTitle ?? (source ? headlineOf(source) : "(caz fără sursă)");
}

/** The article that gives a case (`c`) its title: the main source, or the earliest one when there is none. */
export const TITLE_SOURCE = `(select jsonb_build_object('title', a.title, 'publicationName', a.publication_name, 'url', a.url)
              from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id
             where ca.case_id = c.id order by a.id = c.primary_article_id desc, a.published_on limit 1)`;

export async function getCase(caseId: string): Promise<AdminCaseDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(caseId)) return null;
  const db = getPool();
  const { rows } = await db.query<CaseRow>("select * from femicid.cases where id = $1", [caseId]);
  const row = rows[0];
  if (!row) return null;
  const [ages, articles, mergedFrom] = await Promise.all([
    victimAges(db, caseId),
    db.query<{ id: string; url: string; title: string; publication_name: string; published_on: string }>(
      `select a.id, a.url, a.title, a.publication_name, a.published_on
         from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id
        where ca.case_id = $1 order by a.published_on, a.created_at`,
      [caseId],
    ),
    db.query<{ id: string; display_title: string | null; source: Headline | null }>(
      `select c.id, c.display_title, ${TITLE_SOURCE} as source from femicid.cases c where c.merged_into_id = $1`,
      [caseId],
    ),
  ]);
  const list: AdminArticle[] = articles.rows.map((a) => ({
    id: a.id,
    url: a.url,
    title: a.title,
    publicationName: a.publication_name,
    publishedOn: a.published_on,
    isPrimary: a.id === row.primary_article_id,
  }));
  return {
    id: row.id,
    title: titleOf(row.display_title, list.find((a) => a.isPrimary) ?? list[0]),
    workflowStatus: row.workflow_status,
    mergedIntoId: row.merged_into_id,
    fields: fieldsOf(row, ages),
    primaryArticleId: row.primary_article_id,
    reviewRequestedBy: row.review_requested_by,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    articles: list,
    mergedFrom: mergedFrom.rows.map((m) => ({ id: m.id, title: titleOf(m.display_title, m.source) })),
  };
}

export interface AdminCaseListItem {
  id: string;
  title: string;
  workflowStatus: WorkflowStatus;
  classificationStatus: ClassificationStatus;
  incidentDate: string | null;
  incidentDatePrecision: DatePrecision | null;
  countyCode: string | null;
  locality: string | null;
  articleCount: number;
  updatedAt: Date;
}

/** Filter value for the cases without a county. */
export const NO_COUNTY = "none";

export interface CaseListQuery {
  status: WorkflowStatus | "active" | null;
  /** County code, NO_COUNTY, or null for all cases. */
  county: string | null;
  q: string | null;
  page: number;
}

export const ADMIN_PAGE_SIZE = 50;

function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function listCases(query: CaseListQuery): Promise<{ items: AdminCaseListItem[]; total: number }> {
  const status = query.status === "active" ? null : query.status;
  const { rows } = await getPool().query<{
    id: string;
    workflow_status: WorkflowStatus;
    classification_status: ClassificationStatus;
    incident_date: string | null;
    incident_date_precision: DatePrecision | null;
    county_code: string | null;
    locality: string | null;
    display_title: string | null;
    source: Headline | null;
    article_count: string;
    updated_at: Date;
    total: string;
  }>(
    `select c.id, c.workflow_status, c.classification_status, c.incident_date, c.incident_date_precision,
            c.county_code, c.locality, c.display_title, c.updated_at, ${TITLE_SOURCE} as source,
            (select count(*) from femicid.case_articles ca where ca.case_id = c.id) as article_count,
            count(*) over () as total
       from femicid.cases c
      where ($1::text is null or c.workflow_status = $1)
        and ($2::boolean is false or c.workflow_status <> 'merged')
        and ($3::text is null or c.county_code = $3 or ($3 = '${NO_COUNTY}' and c.county_code is null))
        and ($4::text is null
             or c.id::text = $5
             or c.display_title ilike $4 or c.locality ilike $4
             or exists (select 1 from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id
                         where ca.case_id = c.id and (a.title ilike $4 or a.publication_name ilike $4 or a.url ilike $4)))
      order by c.updated_at desc
      limit $6 offset $7`,
    [
      status,
      query.status === "active",
      query.county,
      query.q ? likePattern(query.q) : null,
      query.q?.trim().toLowerCase() ?? null,
      ADMIN_PAGE_SIZE,
      (query.page - 1) * ADMIN_PAGE_SIZE,
    ],
  );
  return {
    total: Number(rows[0]?.total ?? 0),
    items: rows.map((r) => ({
      id: r.id,
      title: titleOf(r.display_title, r.source),
      workflowStatus: r.workflow_status,
      classificationStatus: r.classification_status,
      incidentDate: r.incident_date,
      incidentDatePrecision: r.incident_date_precision,
      countyCode: r.county_code,
      locality: r.locality,
      articleCount: Number(r.article_count),
      updatedAt: r.updated_at,
    })),
  };
}

/** Other cases in the same county with an incident in the same month: possible duplicates. */
export async function possibleDuplicates(c: AdminCaseDetail): Promise<AdminCaseListItem[]> {
  const { countyCode, incidentDate } = c.fields;
  if (!countyCode || !incidentDate || incidentDate.length < 7) return [];
  const { items } = await listCases({ status: "active", county: countyCode, q: null, page: 1 });
  return items.filter((i) => i.id !== c.id && i.incidentDate?.slice(0, 7) === incidentDate.slice(0, 7)).slice(0, 5);
}

export async function statusCounts(): Promise<Record<WorkflowStatus, number>> {
  const { rows } = await getPool().query<{ workflow_status: WorkflowStatus; count: string }>(
    "select workflow_status, count(*) from femicid.cases group by workflow_status",
  );
  const counts: Record<WorkflowStatus, number> = { draft: 0, in_review: 0, published: 0, unpublished: 0, merged: 0 };
  for (const r of rows) counts[r.workflow_status] = Number(r.count);
  return counts;
}
