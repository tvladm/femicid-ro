import "server-only";
import { actorLabel, OWNER_REQUEST_ACTOR } from "@/lib/auth/types";
import { getPool } from "@/lib/db/pool";
import { headlineOf } from "@/lib/formatting/headline";
import { getCounty, isCountyCode } from "@/lib/geography/counties";
import { REPORT_TYPE_LABELS } from "@/lib/ingestion/labels";
import { csvCell } from "@/lib/statistics/csv";
import { auditActionLabel } from "./audit-labels";
import type { WorkflowStatus } from "./validation";
import { WORKFLOW_STATUS_LABELS } from "./workflow";

/**
 * One file for checking the archive against other lists (owner's need, 31
 * December 2026): every case, also the withdrawn and merged ones, with its
 * merges and separations; every article of each case, so a report added to the
 * wrong case can be found; and the articles the AI rejected, each with the
 * recorded reason. For administrators only; internal notes, victims' ages and
 * reviewers are left out.
 */

export const EXPORT_COLUMNS = [
  "tip", "statut", "titlu", "judet", "localitate", "data_incidentului", "data_articolului", "adresa", "nr_articole", "motiv", "id", "unit_cu",
  "tip_relatare", "istoric",
] as const;

/** The host refuses answers over 4.5 MB: the rejected articles, newest first, fill what the cases leave of this. */
export const MAX_EXPORT_BYTES = 4_200_000;
const MAX_REJECTED = 8_000;

interface HistoryEntry {
  at: string;
  ai: boolean;
  action: string;
  same: boolean | null;
}

interface ExportRow {
  kind: "caz" | "articol la caz" | "articol respins";
  status: WorkflowStatus | "rejected";
  title: string | null;
  publication: string | null;
  county: string | null;
  locality: string | null;
  incident_date: string | null;
  published_on: string | null;
  url: string | null;
  articles: number | null;
  reason: string | null;
  id: string;
  /** The case that has this case's articles now, or the case of the article. */
  case_id: string | null;
  report_type: string | null;
  history: HistoryEntry[] | string | null;
}

const LOCAL_TIME = (column: string) => `to_char(${column} at time zone 'Europe/Bucharest', 'YYYY-MM-DD HH24:MI')`;

const CASES = `
  select 'caz' as kind, c.workflow_status as status, coalesce(c.display_title, a.title) as title, a.publication_name as publication,
         c.county_code as county, c.locality,
         c.incident_date, a.published_on::text as published_on, a.url,
         (select count(*)::int from femicid.case_articles ca where ca.case_id = c.id) as articles,
         last.details->>'reason' as reason, c.id::text as id, c.merged_into_id::text as case_id, null::text as report_type,
         (select jsonb_agg(jsonb_build_object('at', ${LOCAL_TIME("h.occurred_at")}, 'ai', h.actor_id is null and h.actor_label <> $1, 'action', h.action,
                                              'same', h.details->'sameIncident') order by h.id)
            from femicid.audit_logs h
           where h.case_id = c.id
             and h.action in ('incident.published', 'case.published', 'case.republished', 'case.unpublished',
                              'case.merged', 'case.merge_confirmed', 'case.merge_unread', 'case.unmerged')) as history
    from femicid.cases c
    -- The decision that took the case off the site; its articles are with the other case once merged.
    left join lateral (
      select l.details from femicid.audit_logs l
       where l.case_id = c.id
         and l.action = case c.workflow_status when 'merged' then 'case.merged' when 'unpublished' then 'case.unpublished' end
       order by l.id desc limit 1) last on true
    left join femicid.articles a on a.id = coalesce(c.primary_article_id, (last.details->'movedArticles'->>0)::uuid)
   order by coalesce(c.incident_date, a.published_on::text) desc nulls last, c.id`;

/** What the analysis read in each article, next to the case it is in and how it got there. */
const CASE_ARTICLES = `
  select 'articol la caz' as kind, c.workflow_status as status, a.title, a.publication_name as publication,
         k.extraction->>'county' as county, k.extraction->>'locality' as locality,
         k.extraction->>'incident_date' as incident_date, a.published_on::text as published_on, a.url, null::int as articles,
         left(k.extraction->>'classification_reason', 260) as reason, a.id::text as id, c.id::text as case_id,
         k.extraction->>'report_type' as report_type,
         case when came.case_id is null then 'adăugat direct' else 'a venit cu cazul ' || came.case_id end || ', ' || ${LOCAL_TIME("ca.added_at")} as history
    from femicid.case_articles ca
    join femicid.cases c on c.id = ca.case_id
    join femicid.articles a on a.id = ca.article_id
    left join femicid.candidate_articles k on k.url = a.url
    left join lateral (
      select l.details->>'from' as case_id from femicid.audit_logs l
       where l.case_id = c.id and l.action = 'case.merge_received' and l.details->'movedArticles' ? a.id::text
       order by l.id desc limit 1) came on true
   order by c.id, a.published_on, a.id`;

const REJECTED = `
  select 'articol respins' as kind, 'rejected' as status, k.title, k.publication_name as publication,
         k.extraction->>'county' as county, k.extraction->>'locality' as locality,
         k.extraction->>'incident_date' as incident_date, k.published_on::text as published_on, k.url, null::int as articles,
         left(k.rejection_reason, 260) as reason, k.id::text as id, null::text as case_id, null::text as report_type, null as history
    from femicid.candidate_articles k
   where k.status = 'rejected' and k.extraction_method = 'anthropic'
   order by k.published_on desc nulls last, k.id
   limit ${MAX_REJECTED}`;

function historyText(history: ExportRow["history"]): string | null {
  if (!Array.isArray(history)) return history;
  return history
    .map((h) => {
      // Before "case.merge_unread" existed, a merge that could not be checked was recorded as confirmed.
      const action = h.action === "case.merge_confirmed" && h.same === false ? "case.merge_unread" : h.action;
      return `${h.at} ${h.ai ? "Analiza AI" : "Administrator"} ${auditActionLabel(action)}`;
    })
    .join("; ");
}

function exportLine(r: ExportRow): string {
  return [
    r.kind,
    r.status === "rejected" ? "Respins" : WORKFLOW_STATUS_LABELS[r.status],
    r.title && headlineOf({ title: r.title, publicationName: r.publication, url: r.url ?? "" }),
    r.county && isCountyCode(r.county) ? getCounty(r.county).name : null,
    r.locality,
    r.incident_date,
    r.published_on,
    r.url,
    r.articles,
    r.reason,
    r.id,
    r.case_id,
    r.report_type && r.report_type in REPORT_TYPE_LABELS ? REPORT_TYPE_LABELS[r.report_type as keyof typeof REPORT_TYPE_LABELS] : null,
    historyText(r.history),
  ]
    .map(csvCell)
    .join(",");
}

export async function caseReviewCsv(maxBytes = MAX_EXPORT_BYTES): Promise<string> {
  const pool = getPool();
  const [cases, articles, rejected] = await Promise.all([
    pool.query<ExportRow>(CASES, [actorLabel(OWNER_REQUEST_ACTOR)]),
    pool.query<ExportRow>(CASE_ARTICLES),
    pool.query<ExportRow>(REJECTED),
  ]);
  const lines = [EXPORT_COLUMNS.join(","), ...cases.rows.map(exportLine), ...articles.rows.map(exportLine)];
  let bytes = lines.reduce((sum, line) => sum + Buffer.byteLength(line) + 2, 3);
  for (const row of rejected.rows) {
    const line = exportLine(row);
    bytes += Buffer.byteLength(line) + 2;
    if (bytes > maxBytes) break;
    lines.push(line);
  }
  // BOM so spreadsheet applications read Romanian diacritics correctly.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
