import "server-only";
import { getPool } from "@/lib/db/pool";
import { getCounty, isCountyCode } from "@/lib/geography/counties";
import { csvCell } from "@/lib/statistics/csv";
import type { WorkflowStatus } from "./validation";
import { WORKFLOW_STATUS_LABELS } from "./workflow";

/**
 * One file for checking the archive against other lists (owner's need, 31
 * December 2026): every case, also the withdrawn and merged ones, and the
 * articles the AI rejected, each with the recorded reason. For administrators
 * only; internal notes, victims' ages and reviewers are left out.
 */

export const EXPORT_COLUMNS = [
  "tip", "statut", "titlu", "judet", "localitate", "data_incidentului", "data_articolului", "adresa", "nr_articole", "motiv", "id", "unit_cu",
] as const;

/** Most rejected articles in one file, newest first: the server's answer is limited to about 4 MB. */
const MAX_ARTICLES = 6_000;

interface ExportRow {
  kind: "caz" | "articol respins";
  status: WorkflowStatus | "rejected";
  title: string | null;
  county: string | null;
  locality: string | null;
  incident_date: string | null;
  published_on: string | null;
  url: string | null;
  articles: number | null;
  reason: string | null;
  id: string;
  merged_into: string | null;
}

const CASES = `
  select 'caz' as kind, c.workflow_status as status, coalesce(c.display_title, a.title) as title, c.county_code as county, c.locality,
         c.incident_date, a.published_on::text as published_on, a.url,
         (select count(*)::int from femicid.case_articles ca where ca.case_id = c.id) as articles,
         last.details->>'reason' as reason, c.id::text as id, c.merged_into_id::text as merged_into
    from femicid.cases c
    -- The decision that took the case off the site; its articles are with the other case once merged.
    left join lateral (
      select l.details from femicid.audit_logs l
       where l.case_id = c.id
         and l.action = case c.workflow_status when 'merged' then 'case.merged' when 'unpublished' then 'case.unpublished' end
       order by l.id desc limit 1) last on true
    left join femicid.articles a on a.id = coalesce(c.primary_article_id, (last.details->'movedArticles'->>0)::uuid)
   order by coalesce(c.incident_date, a.published_on::text) desc nulls last, c.id`;

const REJECTED = `
  select 'articol respins' as kind, 'rejected' as status, k.title, k.extraction->>'county' as county, k.extraction->>'locality' as locality,
         k.extraction->>'incident_date' as incident_date, k.published_on::text as published_on, k.url, null::int as articles,
         left(k.rejection_reason, 260) as reason, k.id::text as id, null::text as merged_into
    from femicid.candidate_articles k
   where k.status = 'rejected' and k.extraction_method = 'anthropic'
   order by k.published_on desc nulls last, k.id
   limit ${MAX_ARTICLES}`;

export async function caseReviewCsv(): Promise<string> {
  const pool = getPool();
  const [cases, rejected] = await Promise.all([pool.query<ExportRow>(CASES), pool.query<ExportRow>(REJECTED)]);
  const lines = [...cases.rows, ...rejected.rows].map((r) =>
    [
      r.kind,
      r.status === "rejected" ? "Respins" : WORKFLOW_STATUS_LABELS[r.status],
      r.title,
      r.county && isCountyCode(r.county) ? getCounty(r.county).name : null,
      r.locality,
      r.incident_date,
      r.published_on,
      r.url,
      r.articles,
      r.reason,
      r.id,
      r.merged_into,
    ]
      .map(csvCell)
      .join(","),
  );
  // BOM so spreadsheet applications read Romanian diacritics correctly.
  return `\uFEFF${[EXPORT_COLUMNS.join(","), ...lines].join("\r\n")}\r\n`;
}
