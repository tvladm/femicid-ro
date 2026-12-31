import "server-only";
import type pg from "pg";
import { writeAudit, type AuditActor } from "@/lib/admin/audit";
import { addArticleIn, createCaseIn, lockCaseIn, rankPrimaryArticleIn, requireIndependentApproval, TITLE_SOURCE, titleOf, transitionCaseIn } from "@/lib/admin/cases";
import { AdminError } from "@/lib/admin/errors";
import type { ArticleFields, CaseFields } from "@/lib/admin/validation";
import { actorLabel, type Actor, type AdminUser } from "@/lib/auth/types";
import { getPool, withTransaction, type Queryable } from "@/lib/db/pool";
import type { Headline } from "@/lib/formatting/headline";
import { fillCaseCountyIn } from "./case-county";
import { readExtraction } from "./extraction";
import { MERGE_FIELD_LABELS, mergeIncident, type IncidentMember, type MergedIncident } from "./incident";
import { REVIEWABLE_STATUSES, type CandidateStatus } from "./statuses";
import { truncate } from "./text";

/**
 * Editorial decisions on an incident: a candidate article together with the
 * other articles grouped with it automatically (same county, compatible date,
 * no conflicting facts). A candidate without a group is an incident with one
 * article. Every decision is an editor's (callers check requireAdmin) and is
 * recorded in the audit log in the same transaction.
 */

export interface IncidentMemberView extends IncidentMember {
  status: CandidateStatus;
  sourceName: string | null;
  discoveredAt: Date;
}

export interface IncidentView {
  /** Group id (the lead candidate), or null for a single article. */
  groupId: string | null;
  members: IncidentMemberView[];
  merged: MergedIncident;
  suggestedCase: { id: string; title: string; status: string } | null;
  /** Concurrency token: changes when any member changes. */
  token: string;
}

const STALE = "Articolele au fost modificate între timp (de exemplu de o sincronizare sau de alt administrator). Reîncărcați pagina.";

function actorOf(admin: Actor): AuditActor {
  return { userId: admin.userId, label: actorLabel(admin) };
}

interface MemberRow {
  id: string;
  title: string;
  url: string;
  publication_name: string | null;
  published_on: string | null;
  fetch_status: string | null;
  extraction: unknown;
  status: CandidateStatus;
  source_name: string | null;
  discovered_at: Date;
  updated_at: Date;
  incident_group: string | null;
  suggested_case_id: string | null;
}

const MEMBER_COLUMNS = `c.id, c.title, c.url, c.publication_name, c.published_on::text as published_on, c.fetch_status, c.extraction, c.status,
  s.name as source_name, c.discovered_at, c.updated_at, c.incident_group, c.suggested_case_id`;

function tokenOf(rows: MemberRow[]): string {
  return rows
    .map((r) => `${r.id}@${r.updated_at.toISOString()}`)
    .sort()
    .join(",");
}

function toMember(r: MemberRow): IncidentMemberView {
  return {
    id: r.id,
    title: r.title,
    url: r.url,
    publicationName: r.publication_name ?? r.source_name,
    publishedOn: r.published_on,
    fetchStatus: r.fetch_status,
    extraction: readExtraction(r.extraction),
    status: r.status,
    sourceName: r.source_name,
    discoveredAt: r.discovered_at,
  };
}

/** The reviewable members of the candidate's incident (locked when `lock`). */
async function loadMembers(db: Queryable, candidateId: string, lock: boolean): Promise<MemberRow[]> {
  if (!/^[0-9a-f-]{36}$/i.test(candidateId)) return [];
  const { rows: self } = await db.query<{ incident_group: string | null; status: string }>(
    "select incident_group, status from femicid.candidate_articles where id = $1",
    [candidateId],
  );
  if (!self[0] || !REVIEWABLE_STATUSES.includes(self[0].status)) return [];
  const group = self[0].incident_group;
  const { rows } = await db.query<MemberRow>(
    `select ${MEMBER_COLUMNS}
       from femicid.candidate_articles c left join femicid.news_sources s on s.id = c.source_id
      where ${group ? "c.incident_group = $1" : "c.id = $1"} and c.status = any($2::text[])
      order by c.id
      ${lock ? "for update of c" : ""}`,
    [group ?? candidateId, REVIEWABLE_STATUSES],
  );
  return rows;
}

export async function getIncident(candidateId: string): Promise<IncidentView | null> {
  const db = getPool();
  const rows = await loadMembers(db, candidateId, false);
  if (!rows.length) return null;
  const members = rows.map(toMember).sort((a, b) => (a.publishedOn ?? "9999").localeCompare(b.publishedOn ?? "9999") || a.id.localeCompare(b.id));
  const suggestedId = rows.find((r) => r.suggested_case_id)?.suggested_case_id ?? null;
  let suggestedCase: IncidentView["suggestedCase"] = null;
  if (suggestedId) {
    const { rows: cases } = await db.query<{ id: string; display_title: string | null; source: Headline | null; workflow_status: string }>(
      `select c.id, c.display_title, ${TITLE_SOURCE} as source, c.workflow_status
         from femicid.cases c where c.id = $1 and c.workflow_status <> 'merged'`,
      [suggestedId],
    );
    if (cases[0]) suggestedCase = { id: cases[0].id, title: titleOf(cases[0].display_title, cases[0].source), status: cases[0].workflow_status };
  }
  return { groupId: rows[0].incident_group, members, merged: mergeIncident(members), suggestedCase, token: tokenOf(rows) };
}

async function lockIncident(db: pg.PoolClient, candidateId: string, token: string): Promise<{ rows: MemberRow[]; members: IncidentMemberView[] }> {
  const rows = await loadMembers(db, candidateId, true);
  if (!rows.length) throw new AdminError("Asupra acestor articole s-a luat deja o decizie.");
  if (tokenOf(rows) !== token) throw new AdminError(STALE);
  return { rows, members: rows.map(toMember) };
}

function articleOf(m: IncidentMemberView): ArticleFields {
  return {
    url: m.url,
    title: m.title,
    publicationName: (m.publicationName ?? new URL(m.url).hostname.replace(/^www\./, "")).slice(0, 200),
    publishedOn: m.publishedOn!,
  };
}

function conflictNote(merged: MergedIncident): string | null {
  if (!merged.conflicts.length) return null;
  const lines = merged.conflicts.map((c) => `${MERGE_FIELD_LABELS[c.field]}: ${c.values.join(" / ")}`);
  return `Articolele indică valori diferite (câmpurile au fost lăsate necompletate): ${lines.join("; ")}.`.slice(0, 5000);
}

/** Members without a publication date stay in the queue, suggested for the case. */
async function releaseUndated(db: Queryable, ids: string[], caseId: string) {
  if (!ids.length) return;
  await db.query("update femicid.candidate_articles set incident_group = null, suggested_case_id = $2 where id = any($1::uuid[])", [ids, caseId]);
}

export interface IncidentApproval {
  caseId: string;
  published: boolean;
  /** Published requires a second editor (FEMICID_REQUIRE_INDEPENDENT_APPROVAL). */
  awaitingSecondEditor: boolean;
  attached: number;
  leftInQueue: number;
}

/**
 * Creates a case from the incident's articles. With mode "publish" the editor
 * confirms that the incident meets the published criteria: the case is
 * submitted and published at once (or left in review when an independent
 * second approval is required). With mode "draft" it becomes a draft for
 * detailed editing.
 */
export async function approveIncident(admin: Actor, candidateId: string, token: string, mode: "publish" | "draft"): Promise<IncidentApproval> {
  return withTransaction(async (db) => {
    const { rows, members } = await lockIncident(db, candidateId, token);
    const merged = mergeIncident(members);
    if (!merged.primaryId) {
      throw new AdminError("Niciun articol nu are data publicării. Deschideți formularul detaliat și completați data publicării.");
    }
    const byId = new Map(members.map((m) => [m.id, m]));
    const primary = byId.get(merged.primaryId)!;
    const fields: CaseFields = {
      ...merged.fields,
      displayTitle: null,
      classificationStatus: mode === "publish" ? "meets_criteria" : "needs_verification",
      internalNotes: conflictNote(merged),
    };
    const group = rows[0].incident_group;
    const { caseId } = await createCaseIn(db, admin, fields, articleOf(primary), {
      fromCandidate: primary.id,
      ...(group ? { incidentGroup: group, articles: merged.attachable.length } : {}),
    });
    for (const id of merged.attachable) {
      if (id !== primary.id) await addArticleIn(db, admin, caseId, articleOf(byId.get(id)!), false, { fromCandidate: id });
    }
    await db.query(
      `update femicid.candidate_articles set status = 'approved', case_id = $2, reviewed_by = $3, reviewed_at = now() where id = any($1::uuid[])`,
      [merged.attachable, caseId, admin.userId],
    );
    await releaseUndated(db, merged.undated, caseId);
    let published = false;
    let awaitingSecondEditor = false;
    if (mode === "publish") {
      await transitionCaseIn(db, admin, caseId, null, "submit", null);
      if (requireIndependentApproval()) awaitingSecondEditor = true;
      else {
        await transitionCaseIn(db, admin, caseId, null, "publish", null);
        published = true;
      }
    }
    await writeAudit(db, actorOf(admin), {
      action: published ? "incident.published" : "incident.approved",
      entityType: "candidate",
      entityId: primary.id,
      caseId,
      details: {
        articles: merged.attachable.map((id) => byId.get(id)!.url),
        leftInQueue: merged.undated.length,
        conflicts: merged.conflicts.map((c) => c.field),
        mode,
      },
    });
    return { caseId, published, awaitingSecondEditor, attached: merged.attachable.length, leftInQueue: merged.undated.length };
  });
}

/** Adds the incident's articles to an existing case (e.g. the suggested one); `reason` is the AI's, for the case's history. */
export async function associateIncident(
  admin: Actor,
  candidateId: string,
  token: string,
  caseId: string,
  reason?: string,
): Promise<{ caseId: string; attached: number; publicChanged: boolean }> {
  if (!/^[0-9a-f-]{36}$/i.test(caseId)) throw new AdminError("Identificatorul cazului nu este valid.", "caseId");
  return withTransaction(async (db) => {
    const { members } = await lockIncident(db, candidateId, token);
    const { rowCount } = await db.query("select 1 from femicid.cases where id = $1", [caseId]);
    if (!rowCount) throw new AdminError("Cazul nu există. Verificați identificatorul.", "caseId");
    const dated = members.filter((m) => m.publishedOn);
    if (!dated.length) throw new AdminError("Niciun articol nu are data publicării. Folosiți formularul detaliat.");
    let publicChanged = false;
    for (const m of dated) {
      const r = await addArticleIn(db, admin, caseId, articleOf(m), false, { fromCandidate: m.id });
      publicChanged ||= r.publicChanged;
    }
    await db.query(
      `update femicid.candidate_articles set status = 'associated', case_id = $2, reviewed_by = $3, reviewed_at = now() where id = any($1::uuid[])`,
      [dated.map((m) => m.id), caseId, admin.userId],
    );
    // One publication per case: a report from a more trusted publication becomes the case's source.
    const row = await lockCaseIn(db, caseId);
    if (row && row.workflow_status !== "merged" && (await rankPrimaryArticleIn(db, admin, row))) publicChanged ||= row.workflow_status === "published";
    // A later report may name the place the earlier ones did not.
    if ((await fillCaseCountyIn(db, admin, caseId))?.publicChanged) publicChanged = true;
    await releaseUndated(
      db,
      members.filter((m) => !m.publishedOn).map((m) => m.id),
      caseId,
    );
    await writeAudit(db, actorOf(admin), {
      action: "incident.associated",
      entityType: "candidate",
      entityId: dated[0].id,
      caseId,
      details: { articles: dated.map((m) => m.url), ...(reason ? { reason: truncate(reason, 500) } : {}) },
    });
    return { caseId, attached: dated.length, publicChanged };
  });
}

/**
 * Rejects every article of the incident. As for single articles, extracted
 * facts and quotes are deleted; URL, headline and reason are kept so the
 * articles are not imported again.
 */
export async function rejectIncident(admin: AdminUser, candidateId: string, token: string, reason: string): Promise<number> {
  const text = reason.trim();
  if (!text) throw new AdminError("Scrieți motivul respingerii.", "reason");
  if (text.length > 500) throw new AdminError("Motivul poate avea cel mult 500 de caractere.", "reason");
  return withTransaction(async (db) => {
    const { members } = await lockIncident(db, candidateId, token);
    await db.query(
      `update femicid.candidate_articles set status = 'rejected', rejection_reason = $2, reviewed_by = $3, reviewed_at = now(),
         extraction = null, summary = null, analysis_notes = null, duplicate_matches = '[]'::jsonb, review_note = null, suggested_case_id = null
       where id = any($1::uuid[])`,
      [members.map((m) => m.id), text, admin.userId],
    );
    for (const m of members) {
      await writeAudit(db, actorOf(admin), {
        action: "candidate.rejected",
        entityType: "candidate",
        entityId: m.id,
        details: { url: m.url, title: m.title, reason: text, previousStatus: m.status, ...(members.length > 1 ? { withGroup: members.length } : {}) },
      });
    }
    return members.length;
  });
}

/**
 * Takes an article out of its group (the editor judged it is about another
 * incident). It is never regrouped automatically. If it led the group, the
 * earliest remaining member becomes the lead.
 */
export async function detachCandidate(admin: AdminUser, id: string, token: string): Promise<void> {
  await withTransaction(async (db) => {
    const { rows } = await lockIncident(db, id, token);
    const group = rows[0].incident_group;
    if (!group || rows.length < 2) throw new AdminError("Articolul nu face parte dintr-un grup.");
    await db.query("update femicid.candidate_articles set incident_group = null, grouping_locked = true where id = $1", [id]);
    // Members that are no longer reviewable keep their group id only if the group still exists; re-lead the rest.
    const rest = rows.filter((r) => r.id !== id).sort((a, b) => a.discovered_at.getTime() - b.discovered_at.getTime() || a.id.localeCompare(b.id));
    if (rest.length === 1) {
      await db.query("update femicid.candidate_articles set incident_group = null where incident_group = $1", [group]);
    } else if (group === id) {
      await db.query("update femicid.candidate_articles set incident_group = $2 where incident_group = $1", [group, rest[0].id]);
    }
    await writeAudit(db, actorOf(admin), {
      action: "candidate.detached",
      entityType: "candidate",
      entityId: id,
      details: { url: rows.find((r) => r.id === id)!.url, groupSize: rows.length },
    });
  });
}
