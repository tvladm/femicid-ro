import "server-only";
import { getPool } from "@/lib/db/pool";
import type { DuplicateMatch } from "./dedup";
import { readExtraction, type Extraction } from "./extraction";
import type { CandidateStatus } from "./review";
import { aiSpendThisMonth, readIngestionSettings, type IngestionSettings } from "./settings";

/** Read models for the administration area (never used by public pages). */

export const CANDIDATE_PAGE_SIZE = 50;

export interface CandidateListItem {
  id: string;
  title: string;
  url: string;
  publicationName: string | null;
  publishedOn: string | null;
  status: CandidateStatus;
  origin: "feed" | "manual" | "batch" | "backfill";
  classification: Extraction["classification"] | null;
  countyCode: string | null;
  duplicateLevel: "likely" | "possible" | null;
  discoveredAt: Date;
  lastError: string | null;
  /** Articles in the same incident group shown in this row (1 when not grouped). */
  groupSize: number;
}

export type CandidateFilter = CandidateStatus | "open" | "weak" | "duplicates" | "all";

/**
 * True for every article of an incident group (or a lone article) that has an
 * open article with a clear signal: an editor's "needs verification" mark, or
 * an analysis other than "requires_review". Groups without one hold only weak
 * signals and are listed apart, so the main review list stays short.
 */
const GROUP_STRONG = `bool_or(status = 'needs_verification'
                or (status = 'pending_review' and coalesce(extraction->>'classification', '') <> 'requires_review'))
         over (partition by coalesce(incident_group, id))`;

function duplicateLevel(matches: unknown): "likely" | "possible" | null {
  if (!Array.isArray(matches) || !matches.length) return null;
  return matches.some((m) => (m as DuplicateMatch).level === "likely") ? "likely" : "possible";
}

export async function listCandidates(filter: CandidateFilter, page: number, q: string | null): Promise<{ items: CandidateListItem[]; total: number }> {
  const { rows } = await getPool().query<{
    id: string;
    title: string;
    url: string;
    publication_name: string | null;
    published_on: string | null;
    status: CandidateStatus;
    origin: CandidateListItem["origin"];
    extraction: unknown;
    duplicate_matches: unknown;
    discovered_at: Date;
    last_error: string | null;
    group_size: string;
    case_county: string | null;
    total: string;
  }>(
    // One row per incident group: the group's first matching article stands for the others.
    // "open" holds the groups with a clear signal (or an editor's mark); "weak" the
    // groups whose open articles the analysis only marked "requires_review".
    `with grouped as (
       select *, ${GROUP_STRONG} as group_strong
         from femicid.candidate_articles
     ),
     matching as (
       select id, title, url, publication_name, published_on, status, origin, extraction, duplicate_matches, discovered_at, last_error, priority, case_id,
              count(*) over (partition by coalesce(incident_group, id)) as group_size,
              row_number() over (partition by coalesce(incident_group, id)
                                 order by case when status = 'pending_review' then 0 else 1 end, published_on nulls last, discovered_at, id) as rank
         from grouped
        where case $1
              when 'all' then true
              when 'open' then status in ('pending_review', 'needs_verification') and group_strong
              when 'weak' then status = 'pending_review' and not group_strong
              when 'duplicates' then status in ('pending_review', 'needs_verification', 'saved', 'likely_irrelevant')
                                     and jsonb_array_length(duplicate_matches) > 0
              else status = $1
            end
          and ($2::text is null or title ilike $2 or url ilike $2 or publication_name ilike $2)
     )
     select matching.*, count(*) over () as total,
            -- The county of the case the article belongs to (of the case that kept it, when merged).
            (select coalesce(kept.county_code, c.county_code) from femicid.cases c left join femicid.cases kept on kept.id = c.merged_into_id
              where c.id = matching.case_id) as case_county
       from matching where rank = 1
      order by case when status = 'pending_review' then 0 else 1 end, priority, discovered_at desc, id
      limit $3 offset $4`,
    [filter, q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null, CANDIDATE_PAGE_SIZE, (page - 1) * CANDIDATE_PAGE_SIZE],
  );
  return {
    total: Number(rows[0]?.total ?? 0),
    items: rows.map((r) => {
      const e = readExtraction(r.extraction);
      return {
        id: r.id,
        title: r.title,
        url: r.url,
        publicationName: r.publication_name,
        publishedOn: r.published_on,
        status: r.status,
        origin: r.origin,
        classification: e?.classification ?? null,
        countyCode: e?.county ?? r.case_county,
        duplicateLevel: duplicateLevel(r.duplicate_matches),
        discoveredAt: r.discovered_at,
        lastError: r.last_error,
        groupSize: Number(r.group_size),
      };
    }),
  };
}

export interface CandidateDetail extends Omit<CandidateListItem, "groupSize"> {
  summary: string | null;
  sourceName: string | null;
  fetchStatus: string | null;
  extraction: Extraction | null;
  extractionMethod: "heuristic" | "anthropic" | null;
  methodologyVersion: string | null;
  aiModel: string | null;
  analysisNotes: string | null;
  analyzedAt: Date | null;
  duplicates: DuplicateMatch[];
  reviewNote: string | null;
  rejectionReason: string | null;
  reviewedAt: Date | null;
  reviewerName: string | null;
  /** Decided (rejected, published or added to a case) by the AI analysis, not by an editor. */
  decidedByAi: boolean;
  caseId: string | null;
  attempts: number;
  nextAttemptAt: Date | null;
  version: string;
}

export async function getCandidate(id: string): Promise<CandidateDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows } = await getPool().query<{
    id: string;
    title: string;
    url: string;
    publication_name: string | null;
    published_on: string | null;
    status: CandidateStatus;
    origin: CandidateListItem["origin"];
    summary: string | null;
    source_name: string | null;
    fetch_status: string | null;
    extraction: unknown;
    extraction_method: CandidateDetail["extractionMethod"];
    methodology_version: string | null;
    ai_model: string | null;
    analysis_notes: string | null;
    analyzed_at: Date | null;
    duplicate_matches: unknown;
    review_note: string | null;
    rejection_reason: string | null;
    reviewed_at: Date | null;
    reviewed_by: string | null;
    reviewer_name: string | null;
    case_id: string | null;
    attempts: number;
    next_attempt_at: Date | null;
    discovered_at: Date;
    last_error: string | null;
    updated_at: Date;
  }>(
    `select c.*, s.name as source_name, a.display_name as reviewer_name
       from femicid.candidate_articles c
       left join femicid.news_sources s on s.id = c.source_id
       left join femicid.administrators a on a.user_id = c.reviewed_by
      where c.id = $1`,
    [id],
  );
  const r = rows[0];
  if (!r) return null;
  const extraction = readExtraction(r.extraction);
  const duplicates = Array.isArray(r.duplicate_matches) ? (r.duplicate_matches as DuplicateMatch[]) : [];
  return {
    id: r.id,
    title: r.title,
    url: r.url,
    publicationName: r.publication_name,
    publishedOn: r.published_on,
    status: r.status,
    origin: r.origin,
    classification: extraction?.classification ?? null,
    countyCode: extraction?.county ?? null,
    duplicateLevel: duplicateLevel(duplicates),
    discoveredAt: r.discovered_at,
    lastError: r.last_error,
    summary: r.summary,
    sourceName: r.source_name,
    fetchStatus: r.fetch_status,
    extraction,
    extractionMethod: r.extraction_method,
    methodologyVersion: r.methodology_version,
    aiModel: r.ai_model,
    analysisNotes: r.analysis_notes,
    analyzedAt: r.analyzed_at,
    duplicates,
    reviewNote: r.review_note,
    rejectionReason: r.rejection_reason,
    reviewedAt: r.reviewed_at,
    reviewerName: r.reviewer_name,
    decidedByAi: ["rejected", "approved", "associated"].includes(r.status) && r.reviewed_by === null,
    caseId: r.case_id,
    attempts: r.attempts,
    nextAttemptAt: r.next_attempt_at,
    version: r.updated_at.toISOString(),
  };
}

export async function candidateCounts(): Promise<Record<CandidateStatus, number> & { duplicates: number; open: number; weak: number }> {
  const { rows } = await getPool().query<{ status: CandidateStatus; count: string; duplicates: string; open: string; weak: string }>(
    `with grouped as (select status, duplicate_matches, ${GROUP_STRONG} as group_strong from femicid.candidate_articles)
     select status, count(*) as count,
            count(*) filter (where jsonb_array_length(duplicate_matches) > 0) as duplicates,
            count(*) filter (where status in ('pending_review', 'needs_verification') and group_strong) as open,
            count(*) filter (where status = 'pending_review' and not group_strong) as weak
       from grouped group by status`,
  );
  const counts = {
    queued: 0,
    pending_review: 0,
    likely_irrelevant: 0,
    needs_verification: 0,
    saved: 0,
    approved: 0,
    associated: 0,
    rejected: 0,
    failed: 0,
    duplicates: 0,
    open: 0,
    weak: 0,
  };
  for (const r of rows) {
    counts[r.status] = Number(r.count);
    counts.open += Number(r.open);
    counts.weak += Number(r.weak);
    if (["pending_review", "needs_verification", "saved", "likely_irrelevant"].includes(r.status)) counts.duplicates += Number(r.duplicates);
  }
  return counts;
}

export interface SourceListItem {
  id: string;
  name: string;
  kind: "rss" | "sitemap" | "listing" | "gdelt";
  feedUrl: string;
  homepageUrl: string | null;
  searchQuery: string | null;
  linkPattern: string | null;
  scope: "national" | "regional" | "official" | "search";
  countyCode: string | null;
  catalogueKey: string | null;
  monitor: boolean;
  termsCheckedAt: Date | null;
  enabled: boolean;
  pollIntervalHours: number;
  maxItemsPerRun: number;
  notes: string | null;
  nextCheckAt: Date | null;
  lastCheckedAt: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
  consecutiveFailures: number;
  candidates: number;
}

export async function listSources(): Promise<SourceListItem[]> {
  const { rows } = await getPool().query<{
    id: string;
    name: string;
    kind: SourceListItem["kind"];
    feed_url: string;
    homepage_url: string | null;
    search_query: string | null;
    link_pattern: string | null;
    scope: SourceListItem["scope"];
    county_code: string | null;
    catalogue_key: string | null;
    monitor: boolean;
    terms_checked_at: Date | null;
    enabled: boolean;
    poll_interval_hours: number;
    max_items_per_run: number;
    notes: string | null;
    next_check_at: Date | null;
    last_checked_at: Date | null;
    last_success_at: Date | null;
    last_error: string | null;
    consecutive_failures: number;
    candidates: string;
  }>(
    `select s.*, (select count(*) from femicid.candidate_articles c where c.source_id = s.id) as candidates
       from femicid.news_sources s order by s.name, s.kind`,
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    feedUrl: r.feed_url,
    homepageUrl: r.homepage_url,
    searchQuery: r.search_query,
    linkPattern: r.link_pattern,
    scope: r.scope,
    countyCode: r.county_code,
    catalogueKey: r.catalogue_key,
    monitor: r.monitor,
    termsCheckedAt: r.terms_checked_at,
    enabled: r.enabled,
    pollIntervalHours: r.poll_interval_hours,
    maxItemsPerRun: r.max_items_per_run,
    notes: r.notes,
    nextCheckAt: r.next_check_at,
    lastCheckedAt: r.last_checked_at,
    lastSuccessAt: r.last_success_at,
    lastError: r.last_error,
    consecutiveFailures: r.consecutive_failures,
    candidates: Number(r.candidates),
  }));
}

export async function getSource(id: string): Promise<SourceListItem | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await listSources()).find((s) => s.id === id) ?? null;
}

export interface RunListItem {
  id: string;
  trigger: "schedule" | "manual" | "import";
  triggeredByName: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  status: "running" | "succeeded" | "partial" | "failed" | "skipped";
  sourcesChecked: number;
  itemsSeen: number;
  candidatesCreated: number;
  candidatesAnalyzed: number;
  aiCalls: number;
  failures: number;
  estimatedCostUsd: number;
  log: { at: string; level: "info" | "warn" | "error"; message: string }[];
}

export async function listRuns(limit = 20): Promise<RunListItem[]> {
  const { rows } = await getPool().query<{
    id: string;
    trigger: RunListItem["trigger"];
    triggered_by_name: string | null;
    started_at: Date;
    finished_at: Date | null;
    status: RunListItem["status"];
    sources_checked: number;
    items_seen: number;
    candidates_created: number;
    candidates_analyzed: number;
    ai_calls: number;
    failures: number;
    estimated_cost_usd: string;
    log: RunListItem["log"];
  }>(
    `select r.*, a.display_name as triggered_by_name
       from femicid.ingestion_runs r left join femicid.administrators a on a.user_id = r.triggered_by
      order by r.started_at desc limit $1`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    trigger: r.trigger,
    triggeredByName: r.triggered_by_name,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    status: r.status,
    sourcesChecked: r.sources_checked,
    itemsSeen: r.items_seen,
    candidatesCreated: r.candidates_created,
    candidatesAnalyzed: r.candidates_analyzed,
    aiCalls: r.ai_calls,
    failures: r.failures,
    estimatedCostUsd: Number(r.estimated_cost_usd),
    log: Array.isArray(r.log) ? r.log : [],
  }));
}

export interface IngestionOverview {
  settings: IngestionSettings;
  spend: { usd: number; calls: number };
  lastRun: RunListItem | null;
  lastSuccessfulRunAt: Date | null;
}

export async function ingestionOverview(): Promise<IngestionOverview> {
  const db = getPool();
  const [settings, spend, runs, success] = await Promise.all([
    readIngestionSettings(db),
    aiSpendThisMonth(db),
    listRuns(1),
    db.query<{ finished_at: Date | null }>(
      "select max(finished_at) as finished_at from femicid.ingestion_runs where status in ('succeeded', 'partial')",
    ),
  ]);
  return { settings, spend, lastRun: runs[0] ?? null, lastSuccessfulRunAt: success.rows[0]?.finished_at ?? null };
}

/**
 * The next article to review: articles with a clear signal before weak ones,
 * then the most recently published first (new reports before historical
 * backfill results).
 */
export async function nextOpenCandidate(): Promise<string | null> {
  const { rows } = await getPool().query<{ id: string }>(
    `with grouped as (select id, status, priority, published_on, discovered_at, ${GROUP_STRONG} as group_strong from femicid.candidate_articles)
     select id from grouped
      where status = 'pending_review'
      order by group_strong desc, priority, coalesce(published_on, discovered_at::date) desc, discovered_at, id
      limit 1`,
  );
  return rows[0]?.id ?? null;
}

/** Articles waiting in the queue (for the duplicate check's reminder). */
export async function queuedCount(): Promise<number> {
  const { rows } = await getPool().query<{ n: string }>("select count(*) as n from femicid.candidate_articles where status = 'queued'");
  return Number(rows[0].n);
}
