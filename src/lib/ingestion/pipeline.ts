import "server-only";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { revalidateTag } from "next/cache";
import { AdminError } from "@/lib/admin/errors";
import { publishListedCase, restoreIfWithdrawnByAi } from "@/lib/admin/cases";
import { AI_ACTOR } from "@/lib/auth/types";
import { deleteOldMessages } from "@/lib/contact/messages";
import { PUBLIC_DATA_TAG } from "@/lib/data/published";
import { getPool, type Queryable } from "@/lib/db/pool";
import { todayInBucharest } from "@/lib/formatting/dates";
import { CASE_NOUN, formatQuantity } from "@/lib/formatting/plural";
import { normalizeArticleUrl } from "@/lib/admin/urls";
import { fetchArticlePage, TransientError } from "./article-page";
import { AI_REANALYSIS_WHERE, AI_RUN_LIMIT_REASON, aiConfigured, analyzeMaterial, compareIncident, type AnalysisContext } from "./analyze";
import type { IncidentSummary } from "./anthropic";
import { asListed, autoDecision, datedByReport, noCaseDecision, type AutoDecision } from "./auto-publish";
import { approveIncident, associateIncident, getIncident } from "./incident-review";
import { caseContexts, tellingQuotes } from "./case-context";
import { fillMissingCounties, fillSeparatedCounties } from "./case-county";
import { applyCorrections } from "./corrections";
import { checkPublishedDefinition } from "./definition-check";
import { recheckDistantMerges } from "./merge-check";
import { casesToCompare, findDuplicates, type DuplicateTarget } from "./dedup";
import {
  DiscoveryParseError,
  extractListingLinks,
  GDELT_WINDOW_DAYS,
  gdeltRequestUrl,
  listingPageUrl,
  newestSitemaps,
  parseGdelt,
  parseSitemap,
  sitemapMayCover,
  type DiscoveredEntry,
} from "./discovery";
import { METHODOLOGY_VERSION, readExtraction, withCounty, withStatedDate, type SourceMaterial } from "./extraction";
import { FeedParseError, parseFeed } from "./feeds";
import { DOCUMENT_READING_MS, isOnSite, isSameSite } from "./detect";
import { decodeText, FetchError, safeFetch, userAgent } from "./fetcher";
import { REVIEWABLE_STATUSES } from "./statuses";
import { matchesTopic } from "./heuristic";
import { HostPolicy } from "./host-policy";
import { isAllowedByRobots } from "./robots";
import { closeRun, maxRunMs, startRun, type RunTrigger } from "./runs";
import { aiSpendThisMonth, readIngestionSettings, type IngestionSettings } from "./settings";
import { truncate } from "./text";
import { TimeLimitError, withTimeLimit } from "./time-limit";

const NEW_ARTICLE_NOUN = { one: "articol nou", many: "articole noi" };
/** How many recorded cases a new femicide report is compared with, at most. */
const COMPARED_CASES = 8;
const QUEUED_ARTICLE_NOUN = { one: "articol", many: "articole" };
const LINK_NOUN = { one: "legătură", many: "legături" };

function isOnSiteUrl(url: string, homepage: string): boolean {
  try {
    return isOnSite(url, new URL(homepage));
  } catch {
    return false;
  }
}

/**
 * Synchronization: discovers new articles in the configured sources (feeds,
 * sitemaps, listing pages, GDELT search), advances historical backfill jobs,
 * then fetches and analyses queued candidates and groups articles about the
 * same incident. Runs never overlap (runs.ts), are bounded in time and in the
 * number of requests, and are recorded in femicid.ingestion_runs. The AI's
 * decisions are applied on their own (auto-publish.ts); what only the rules
 * analysed waits in the review queue.
 *
 * Whatever a run reads is counted as a failed attempt before it is read and
 * cleared when it ends well: something that stops the whole run is then
 * retried later and later, not first thing in every run.
 */

export const MAX_ATTEMPTS = 5;
/** Longest time a run spends on the one-time pass over cases without a county. */
const COUNTY_PASS_MS = 60_000;
/** Longest time a run spends checking published cases against the definition, after the new articles. */
const DEFINITION_PASS_MS = 150_000;
/** Longest the second look at merges between distant reports may take in one run. */
const MERGE_PASS_MS = 120_000;
const MAX_LOG = 200;

export type { RunTrigger };
export type RunStatus = "running" | "succeeded" | "partial" | "failed" | "skipped";

export interface RunSummary {
  runId: string | null;
  status: RunStatus;
  message: string;
  sourcesChecked: number;
  itemsSeen: number;
  candidatesCreated: number;
  candidatesAnalyzed: number;
  aiCalls: number;
  failures: number;
  estimatedCostUsd: number;
  /** The AI could not be used (no credit, budget spent, API failing): articles are waiting. */
  aiStopped: boolean;
}

interface LogLine {
  at: string;
  level: "info" | "warn" | "error";
  message: string;
}

interface RunContext extends AnalysisContext {
  policy: HostPolicy;
  deadline: number;
  fetches: number;
  counters: { sourcesChecked: number; itemsSeen: number; candidatesCreated: number; candidatesAnalyzed: number; failures: number };
  lines: LogLine[];
  targets: DuplicateTarget[] | null;
  backfillSteps: number;
  /** Articles the AI found not to be about a femicide (rejected automatically). */
  aiRejected: number;
  /** Cases the AI published, and articles it added to existing cases. */
  autoPublished: number;
  autoAssociated: number;
  /** Start of the covered period (incident dates), from dataset_settings. */
  coverageStart: string | null;
  /** Runs one step at a time: decisions (duplicates, publication) never overlap. */
  serial: <T>(fn: () => Promise<T>) => Promise<T>;
}

function makeSerial(): RunContext["serial"] {
  let chain: Promise<unknown> = Promise.resolve();
  return <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn);
    chain = run.catch(() => undefined);
    return run;
  };
}

/**
 * How many articles are fetched and analysed at the same time (one host per
 * lane, so per-host pauses still hold). FEMICID_SYNC_CONCURRENCY, 1–8,
 * default 3: AI calls take seconds each, so lanes multiply what one run does.
 */
function analysisLanes(): number {
  const n = Number(process.env.FEMICID_SYNC_CONCURRENCY ?? 3);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, 8) : 3;
}

/** Calendar date in Europe/Bucharest of an ISO timestamp. */
export function bucharestDate(iso: string): string | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : todayInBucharest(date);
}

/** Title shown until the page's own headline is known (manual imports). */
export function placeholderTitle(url: string): string {
  const u = new URL(url);
  return truncate(`${u.host}${u.pathname}`, 500);
}

export function contentHash(material: SourceMaterial): string {
  return createHash("sha256").update(`${material.title}\n${material.summary ?? ""}\n${material.text}`).digest("hex");
}

export function retryDelayMinutes(attempts: number): number {
  return Math.min(15 * 2 ** Math.max(0, attempts - 1), 24 * 60);
}

// ---------------------------------------------------------------------------
// Duplicate targets
// ---------------------------------------------------------------------------

async function loadTargets(db: Queryable): Promise<DuplicateTarget[]> {
  const [cases, candidates] = await Promise.all([
    db.query<{
      id: string;
      title: string | null;
      county_code: string | null;
      incident_date: string | null;
      locality: string | null;
      perpetrator_relationship: string | null;
      ages: (number | null)[] | null;
      first_report: string | null;
    }>(
      `select c.id, c.county_code, c.incident_date, c.locality, c.perpetrator_relationship,
              coalesce(c.display_title, pa.title,
                (select a.title from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id
                  where ca.case_id = c.id order by a.published_on limit 1)) as title,
              (select array_agg(v.age order by v.position) from femicid.victims v where v.case_id = c.id) as ages,
              (select min(a.published_on)::text from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id
                where ca.case_id = c.id) as first_report
         from femicid.cases c
         left join femicid.articles pa on pa.id = c.primary_article_id
        where c.workflow_status <> 'merged'
        order by c.updated_at desc
        limit 3000`,
    ),
    db.query<{ id: string; title: string; published_on: string | null; extraction: unknown }>(
      `select id, title, published_on::text as published_on, extraction from femicid.candidate_articles
        where status in ('pending_review', 'needs_verification', 'saved', 'likely_irrelevant')
          and extraction is not null and discovered_at > now() - interval '180 days'
        order by discovered_at desc
        limit 1000`,
    ),
  ]);
  const targets: DuplicateTarget[] = cases.rows.map((c) => ({
    kind: "case",
    id: c.id,
    title: c.title ?? "",
    countyCode: c.county_code,
    incidentDate: c.incident_date,
    locality: c.locality,
    ages: c.ages ?? [],
    relationship: c.perpetrator_relationship,
    reportedOn: c.first_report,
  }));
  for (const c of candidates.rows) {
    const e = readExtraction(c.extraction);
    if (!e) continue;
    targets.push(candidateTarget(c.id, c.title, c.published_on, e));
  }
  return targets;
}

function candidateTarget(id: string, title: string, publishedOn: string | null, e: NonNullable<ReturnType<typeof readExtraction>>): DuplicateTarget {
  return {
    kind: "candidate",
    id,
    title,
    countyCode: e.county,
    incidentDate: e.incident_date,
    locality: e.locality,
    ages: e.victims.map((v) => v.age),
    relationship: e.perpetrator_relationship,
    reportedOn: publishedOn,
  };
}

// ---------------------------------------------------------------------------
// Fetching documents (feeds, sitemaps, listing pages, search results)
// ---------------------------------------------------------------------------

/** The host asked us to wait longer than a run should block; retry later. */
class DeferredError extends Error {
  constructor(readonly seconds: number) {
    super("deferred");
  }
}

const GZIP_LIMIT = 50_000_000;

interface FetchedDocument {
  status: number;
  url: string;
  headers: Record<string, string>;
  text: string;
}

async function fetchDocument(
  ctx: RunContext,
  url: string,
  accept: string,
  conditional?: { etag: string | null; lastModified: string | null },
): Promise<FetchedDocument> {
  const target = new URL(url);
  const rules = await ctx.policy.robotsFor(target);
  if (!isAllowedByRobots(rules, target.pathname + target.search)) {
    throw new TransientError(`Fișierul robots.txt al site-ului nu permite citirea adresei ${truncate(url, 120)}.`);
  }
  const defer = await ctx.policy.waitTurn(target, rules);
  if (defer) throw new DeferredError(defer);
  const headers: Record<string, string> = { "user-agent": userAgent(), "accept-language": "ro, en;q=0.5" };
  if (conditional?.etag) headers["if-none-match"] = conditional.etag;
  if (conditional?.lastModified) headers["if-modified-since"] = conditional.lastModified;
  const result = await safeFetch(url, { accept, maxBytes: 10_000_000, timeoutMs: 25_000, headers });
  // Sitemaps are often served as .xml.gz files (not as a transfer encoding).
  if (result.body[0] === 0x1f && result.body[1] === 0x8b) {
    try {
      result.body = gunzipSync(result.body, { maxOutputLength: GZIP_LIMIT });
    } catch {
      throw new TransientError("Fișierul comprimat nu a putut fi citit.");
    }
  }
  return { status: result.status, url: result.url, headers: result.headers, text: result.status === 200 ? decodeText(result) : "" };
}

const FEED_ACCEPT = "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8";
const SITEMAP_ACCEPT = "application/xml, text/xml;q=0.9, */*;q=0.5";
const HTML_ACCEPT = "text/html, application/xhtml+xml;q=0.9";
const JSON_ACCEPT = "application/json, text/plain;q=0.5";

function compilePattern(pattern: string | null): RegExp | null {
  if (!pattern) return null;
  try {
    return new RegExp(pattern, "i");
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Discovery (regular monitoring)
// ---------------------------------------------------------------------------

export type SourceKind = "rss" | "sitemap" | "listing" | "gdelt";

interface SourceRow {
  id: string;
  name: string;
  kind: SourceKind;
  feed_url: string;
  homepage_url: string | null;
  link_pattern: string | null;
  poll_interval_hours: number;
  max_items_per_run: number;
  consecutive_failures: number;
  etag: string | null;
  last_modified: string | null;
  last_success_at: Date | null;
}

/** True when the URL already exists as a case article or a candidate. */
async function urlKnown(db: Queryable, url: string): Promise<boolean> {
  const { rowCount } = await db.query(
    "select 1 from femicid.articles where url = $1 union all select 1 from femicid.candidate_articles where url = $1 limit 1",
    [url],
  );
  return (rowCount ?? 0) > 0;
}

interface IngestOptions {
  origin: "feed" | "backfill";
  priority: 0 | 1;
  /** Remember every link looked at (regular monitoring) so it is evaluated once. */
  recordSeen: boolean;
  limit: number;
  pattern: RegExp | null;
  jobId?: string;
  range?: { from: string; to: string };
}

/** A source as far as its links are concerned. */
interface LinkSource {
  id: string;
  name: string;
  /** Where its links must lead; null for a search of the whole press (GDELT). */
  site: string | null;
}

/**
 * Links are credited to the source's publication, so they must lead to its
 * own site: an advertisement or a hacked feed could name any other one. A
 * source without a homepage is held to the site of its feed.
 */
function linkSource(s: { id: string; name: string; kind: SourceKind; feed_url: string; homepage_url: string | null }): LinkSource {
  return { id: s.id, name: s.name, site: s.kind === "gdelt" ? null : (s.homepage_url ?? s.feed_url) };
}

/** Filters discovered links and queues the relevant new ones as candidates. */
async function ingestEntries(
  ctx: RunContext,
  source: LinkSource,
  entries: DiscoveredEntry[],
  opts: IngestOptions,
): Promise<{ seen: number; created: number }> {
  const db = ctx.db;
  let seen = 0;
  let created = 0;
  let elsewhere = 0;
  for (const entry of entries.slice(0, opts.limit)) {
    if (opts.pattern && !opts.pattern.test(entry.url)) continue;
    const normalized = normalizeArticleUrl(entry.url);
    if (!normalized.ok) continue;
    if (opts.recordSeen) {
      const { rowCount: fresh } = await db.query(
        "insert into femicid.feed_items_seen (source_id, url) values ($1, $2) on conflict do nothing",
        [source.id, normalized.url],
      );
      if (!fresh) continue;
    }
    if (source.site && !isSameSite(normalized.url, source.site)) {
      elsewhere++;
      continue;
    }
    seen++;
    const publishedOn = entry.publishedAt ? bucharestDate(entry.publishedAt) : null;
    if (opts.range) {
      if (publishedOn && (publishedOn < opts.range.from || publishedOn > opts.range.to)) continue;
      if (entry.lastModified && entry.lastModified.slice(0, 10) < opts.range.from) continue;
    }
    // Titles derived from the URL use the same filter: with "any killing" they
    // queued far more articles than a run can fetch, and the queue only grew.
    if (!matchesTopic(`${entry.title}\n${entry.summary ?? ""}`, ctx.settings.discoveryFilter)) continue;
    if (await urlKnown(db, normalized.url)) continue;
    const { rowCount } = await db.query(
      `insert into femicid.candidate_articles
         (source_id, origin, url, title, provisional_title, publication_name, published_on, summary, run_id, priority, backfill_job_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) on conflict (url) do nothing`,
      [
        source.id,
        opts.origin,
        normalized.url,
        truncate(entry.title, 500) || placeholderTitle(normalized.url),
        entry.provisionalTitle || !entry.title,
        truncate(source.name, 200),
        publishedOn,
        entry.summary ? truncate(entry.summary, 600) : null,
        ctx.runId,
        opts.priority,
        opts.jobId ?? null,
      ],
    );
    created += rowCount ?? 0;
  }
  if (elsewhere) ctx.log("warn", `${source.name}: ${formatQuantity(elsewhere, LINK_NOUN)} către alte site-uri, ignorate.`);
  return { seen, created };
}

/**
 * With the strict filter, removes from the queue the not-yet-fetched articles
 * found by discovery (feeds, sitemaps, archives) that it would not queue,
 * for example those queued while the filter was "broad". Nothing was fetched
 * or analysed for them, and nothing an editor saw is removed. Their URLs stay
 * in feed_items_seen, so sitemaps do not queue them again.
 */
const PRUNE_LIMIT = 30_000;
async function pruneQueue(ctx: RunContext): Promise<void> {
  const { rows } = await ctx.db.query<{ id: string; title: string; summary: string | null }>(
    `select id, title, summary from femicid.candidate_articles
      where status = 'queued' and origin in ('feed', 'backfill') and attempts = 0 and analyzed_at is null
      order by discovered_at limit ${PRUNE_LIMIT}`,
  );
  const drop = rows.filter((r) => !matchesTopic(`${r.title}\n${r.summary ?? ""}`, "strict")).map((r) => r.id);
  if (!drop.length) return;
  const { rowCount } = await ctx.db.query(
    "delete from femicid.candidate_articles where id = any($1::uuid[]) and status = 'queued' and attempts = 0 and analyzed_at is null",
    [drop],
  );
  if (rowCount) ctx.log("info", `Coadă: ${formatQuantity(rowCount, QUEUED_ARTICLE_NOUN)} fără o femeie ucisă în titlu, scoase din coadă.`);
}

function feedEntries(xml: string): DiscoveredEntry[] {
  return parseFeed(xml).items.map((i) => ({
    url: i.url,
    title: i.title,
    provisionalTitle: false,
    publishedAt: i.publishedAt,
    lastModified: null,
    summary: i.summary,
  }));
}

const newestFirst = (a: DiscoveredEntry, b: DiscoveredEntry) => {
  const ka = a.publishedAt ?? a.lastModified ?? "";
  const kb = b.publishedAt ?? b.lastModified ?? "";
  return ka < kb ? 1 : ka > kb ? -1 : 0;
};

/** Reads a document somebody else wrote, for a limited time. */
const reading = <T,>(read: () => T): T => withTimeLimit(DOCUMENT_READING_MS, read);

/** The newest links of a source, by discovery method. */
async function monitorEntries(
  ctx: RunContext,
  source: SourceRow,
): Promise<{ notModified: true } | { notModified: false; entries: DiscoveredEntry[]; etag: string | null; lastModified: string | null }> {
  const conditional = { etag: source.etag, lastModified: source.last_modified };
  const validators = (d: FetchedDocument) => ({ etag: d.headers.etag?.slice(0, 500) ?? null, lastModified: d.headers["last-modified"]?.slice(0, 200) ?? null });
  const expectOk = (d: FetchedDocument, what: string) => {
    if (d.status !== 200) throw new TransientError(`${what} a răspuns cu codul HTTP ${d.status}.`);
  };
  switch (source.kind) {
    case "rss": {
      const doc = await fetchDocument(ctx, source.feed_url, FEED_ACCEPT, conditional);
      if (doc.status === 304) return { notModified: true };
      expectOk(doc, "Fluxul");
      return { notModified: false, entries: reading(() => feedEntries(doc.text)), ...validators(doc) };
    }
    case "sitemap": {
      const doc = await fetchDocument(ctx, source.feed_url, SITEMAP_ACCEPT, conditional);
      if (doc.status === 304) return { notModified: true };
      expectOk(doc, "Fișierul sitemap");
      const map = reading(() => parseSitemap(doc.text));
      let entries = map.entries;
      if (map.kind === "index") {
        entries = [];
        for (const ref of newestSitemaps(map.sitemaps, 2)) {
          try {
            const child = await fetchDocument(ctx, ref.url, SITEMAP_ACCEPT);
            if (child.status === 200) entries.push(...reading(() => parseSitemap(child.text)).entries);
          } catch (error) {
            if (error instanceof DeferredError) break; // the rest next time
            throw error;
          }
        }
      }
      return { notModified: false, entries: entries.sort(newestFirst), ...validators(doc) };
    }
    case "listing": {
      const doc = await fetchDocument(ctx, listingPageUrl(source.feed_url, 1), HTML_ACCEPT);
      expectOk(doc, "Pagina de listă");
      return { notModified: false, entries: reading(() => extractListingLinks(doc.text, doc.url, compilePattern(source.link_pattern))), etag: null, lastModified: null };
    }
    case "gdelt": {
      const now = Date.now();
      const since = source.last_success_at ? source.last_success_at.getTime() - 2 * 3600_000 : now - 24 * 3600_000;
      const start = new Date(Math.max(since, now - GDELT_WINDOW_DAYS * 86_400_000));
      const doc = await fetchDocument(ctx, gdeltRequestUrl(source.feed_url, start, new Date(now)), JSON_ACCEPT);
      expectOk(doc, "Căutarea GDELT");
      return { notModified: false, entries: reading(() => parseGdelt(doc.text)), etag: null, lastModified: null };
    }
  }
}

function sourceErrorMessage(error: unknown): string | null {
  if (error instanceof TransientError || error instanceof FetchError || error instanceof DiscoveryParseError || error instanceof TimeLimitError) return error.message;
  if (error instanceof FeedParseError) return "Fluxul nu a putut fi citit (format RSS/Atom invalid).";
  return null;
}

async function discoverSource(ctx: RunContext, source: SourceRow): Promise<void> {
  const db = ctx.db;
  ctx.counters.sourcesChecked++;
  // A feed of a publication must be on its own site: one served elsewhere (a
  // proxy or a feed generator scraping the site) would sidestep its robots.txt
  // and terms. Such a source is never fetched.
  if (source.kind !== "gdelt" && source.homepage_url && !isOnSiteUrl(source.feed_url, source.homepage_url)) {
    ctx.counters.failures++;
    ctx.log("error", `${source.name}: adresa nu este pe site-ul publicației; sursa nu este citită. Dezactivați-o.`);
    return;
  }
  // Counted as a failure until it ends well (see the top of this file). The
  // interval doubles with each consecutive failure (at most 8×).
  await db.query(
    `update femicid.news_sources set last_checked_at = now(), consecutive_failures = consecutive_failures + 1,
       next_check_at = now() + make_interval(hours => poll_interval_hours * least(8, power(2, least(consecutive_failures, 8)))::int)
     where id = $1`,
    [source.id],
  );
  try {
    const result = await monitorEntries(ctx, source);
    let created = 0;
    if (!result.notModified) {
      const ingested = await ingestEntries(ctx, linkSource(source), result.entries, {
        origin: "feed",
        priority: 0,
        recordSeen: true,
        limit: source.max_items_per_run,
        pattern: source.kind === "sitemap" ? compilePattern(source.link_pattern) : null,
      });
      ctx.counters.itemsSeen += ingested.seen;
      created = ingested.created;
    }
    ctx.counters.candidatesCreated += created;
    await db.query(
      `update femicid.news_sources set last_checked_at = now(), last_success_at = now(), consecutive_failures = 0,
         last_error = null, etag = $2, last_modified = $3, next_check_at = now() + make_interval(hours => poll_interval_hours)
       where id = $1`,
      [source.id, result.notModified ? source.etag : result.etag, result.notModified ? source.last_modified : result.lastModified],
    );
    ctx.log("info", `${source.name}: ${result.notModified ? "fără modificări" : `${formatQuantity(created, NEW_ARTICLE_NOUN)} în coadă`}.`);
  } catch (error) {
    if (error instanceof DeferredError) {
      await db.query("update femicid.news_sources set consecutive_failures = $3, next_check_at = now() + make_interval(secs => $2) where id = $1", [
        source.id,
        error.seconds,
        source.consecutive_failures,
      ]);
      return;
    }
    const known = sourceErrorMessage(error);
    if (!known) console.error(error);
    const message = known ?? "Eroare neașteptată la verificarea sursei.";
    ctx.counters.failures++;
    ctx.log("warn", `${source.name}: ${message}`);
    await db.query("update femicid.news_sources set last_error = $2, last_error_at = now() where id = $1", [source.id, truncate(message, 1000)]);
  }
}

// ---------------------------------------------------------------------------
// Historical backfill (one small step per job at a time)
// ---------------------------------------------------------------------------

interface JobRow {
  id: string;
  source_id: string;
  name: string;
  kind: SourceKind;
  feed_url: string;
  homepage_url: string | null;
  link_pattern: string | null;
  from_date: string;
  to_date: string;
  cursor: Record<string, unknown>;
  steps: number;
  max_steps: number;
  consecutive_failures: number;
}

const BACKFILL_MAX_FAILURES = 5;

async function backfillStep(ctx: RunContext, job: JobRow): Promise<void> {
  const db = ctx.db;
  const range = { from: job.from_date, to: job.to_date };
  const pattern = compilePattern(job.link_pattern);
  const source = linkSource({ ...job, id: job.source_id });
  const ingest = (entries: DiscoveredEntry[]) =>
    ingestEntries(ctx, source, entries, { origin: "backfill", priority: 1, recordSeen: false, limit: 50_000, pattern, jobId: job.id, range });
  let cursor: Record<string, unknown> = job.cursor ?? {};
  let done = false;
  let note: string | null = null;
  let seen = 0;
  let created = 0;
  const failures = job.consecutive_failures + 1;
  // Counted as a failure until it ends well (see the top of this file).
  await db.query(
    `update femicid.backfill_jobs set status = 'running', last_step_at = now(), consecutive_failures = $2,
       next_step_at = now() + make_interval(mins => $3)
     where id = $1 and status in ('queued', 'running')`,
    [job.id, failures, retryDelayMinutes(failures)],
  );
  try {
    if (failures > BACKFILL_MAX_FAILURES) throw new TransientError("Căutarea a oprit colectarea de mai multe ori.");
    switch (job.kind) {
      case "sitemap": {
        const pending = Array.isArray(cursor.pending) ? (cursor.pending as string[]).slice() : cursor.started ? [] : [job.feed_url];
        const next = pending.shift();
        if (next) {
          const doc = await fetchDocument(ctx, next, SITEMAP_ACCEPT);
          if (doc.status === 200) {
            const map = reading(() => parseSitemap(doc.text));
            if (map.kind === "index") {
              for (const ref of map.sitemaps) if (pending.length < 5000 && sitemapMayCover(ref, range.from, range.to)) pending.push(ref.url);
            } else {
              ({ seen, created } = await ingest(map.entries));
            }
          } else if (doc.status === 429 || doc.status >= 500) {
            throw new TransientError(`Fișierul sitemap a răspuns cu codul HTTP ${doc.status}.`);
          } else {
            note = `Un fișier sitemap nu este disponibil (HTTP ${doc.status}); a fost sărit.`;
          }
        }
        cursor = { started: true, pending };
        done = pending.length === 0;
        break;
      }
      case "listing": {
        const page = typeof cursor.page === "number" ? cursor.page : 1;
        const doc = await fetchDocument(ctx, listingPageUrl(job.feed_url, page), HTML_ACCEPT);
        if (doc.status === 429 || doc.status >= 500) throw new TransientError(`Pagina de listă a răspuns cu codul HTTP ${doc.status}.`);
        const links = doc.status === 200 ? reading(() => extractListingLinks(doc.text, doc.url, pattern)) : [];
        const signature = createHash("sha256").update(links.slice(0, 8).map((l) => l.url).join("\n")).digest("hex");
        const repeated = signature === cursor.lastSignature;
        if (links.length && !repeated) ({ seen, created } = await ingest(links));
        done = !links.length || repeated || !job.feed_url.includes("{page}");
        cursor = { page: page + 1, lastSignature: signature };
        break;
      }
      case "gdelt": {
        const now = Date.now();
        const start = Math.max(Date.parse(`${range.from}T00:00:00Z`), now - GDELT_WINDOW_DAYS * 86_400_000);
        const end = Math.min(Date.parse(`${range.to}T23:59:59Z`), now);
        if (start >= end) {
          done = true;
          note = "Căutarea GDELT acoperă doar aproximativ ultimele trei luni; perioada aleasă este mai veche.";
          break;
        }
        const windowEnd = typeof cursor.windowEnd === "string" ? Date.parse(cursor.windowEnd) : end;
        const windowStart = Math.max(start, windowEnd - 86_400_000);
        const doc = await fetchDocument(ctx, gdeltRequestUrl(job.feed_url, new Date(windowStart), new Date(windowEnd)), JSON_ACCEPT);
        if (doc.status !== 200) throw new TransientError(`Căutarea GDELT a răspuns cu codul HTTP ${doc.status}.`);
        ({ seen, created } = await ingest(reading(() => parseGdelt(doc.text))));
        cursor = { windowEnd: new Date(windowStart).toISOString() };
        done = windowStart <= start;
        break;
      }
      case "rss":
        done = true;
        note = "Fluxurile RSS conțin doar articolele recente; pentru arhivă folosiți fișierul sitemap al site-ului.";
        break;
    }
    const steps = job.steps + 1;
    const finished = done || steps >= job.max_steps;
    if (!done && finished) note = "S-a atins numărul maxim de pași pentru această căutare.";
    await db.query(
      `update femicid.backfill_jobs set steps = $2, cursor = $3, items_seen = items_seen + $4, candidates_created = candidates_created + $5,
         status = $6, consecutive_failures = 0, last_error = coalesce($7, last_error), last_step_at = now(), next_step_at = null,
         finished_at = case when $6 = 'completed' then now() else null end
       where id = $1 and status in ('queued', 'running')`,
      [job.id, steps, JSON.stringify(cursor), seen, created, finished ? "completed" : "running", note],
    );
    ctx.counters.itemsSeen += seen;
    ctx.counters.candidatesCreated += created;
    ctx.backfillSteps++;
  } catch (error) {
    if (error instanceof DeferredError) {
      await db.query("update femicid.backfill_jobs set consecutive_failures = $3, next_step_at = now() + make_interval(secs => $2) where id = $1", [
        job.id,
        error.seconds,
        job.consecutive_failures,
      ]);
      return;
    }
    const known = sourceErrorMessage(error);
    if (!known) console.error(error);
    const message = known ?? "Eroare neașteptată în căutarea istorică.";
    const failed = failures >= BACKFILL_MAX_FAILURES;
    ctx.counters.failures++;
    ctx.log("warn", `Arhivă ${job.name}: ${message}${failed ? " (oprită)" : ""}`);
    await db.query(
      `update femicid.backfill_jobs set consecutive_failures = $2, last_error = $3, last_step_at = now(),
         status = case when $4 then 'failed' else 'running' end,
         next_step_at = case when $4 then null else now() + make_interval(mins => $5) end,
         finished_at = case when $4 then now() else null end
       where id = $1 and status in ('queued', 'running')`,
      [job.id, failures, truncate(message, 1000), failed, retryDelayMinutes(failures)],
    );
  }
}

async function runBackfill(ctx: RunContext, maxSteps: number, until: number): Promise<void> {
  // The archive covers incidents from the coverage start date: active jobs
  // never search before it (jobs that end before it are stopped).
  await ctx.db.query(
    `update femicid.backfill_jobs j
        set status = case when j.to_date < ds.coverage_start then 'cancelled' else j.status end,
            finished_at = case when j.to_date < ds.coverage_start then now() else j.finished_at end,
            from_date = greatest(j.from_date, least(ds.coverage_start, j.to_date))
       from (select coverage_start from femicid.dataset_settings where coverage_start is not null limit 1) ds
      where j.status in ('queued', 'running') and j.from_date < ds.coverage_start`,
  );
  let steps = 0;
  while (steps < maxSteps && Date.now() < until) {
    const { rows: jobs } = await ctx.db.query<JobRow>(
      `select j.id, j.source_id, s.name, s.kind, s.feed_url, s.homepage_url, s.link_pattern, j.from_date::text as from_date, j.to_date::text as to_date,
              j.cursor, j.steps, j.max_steps, j.consecutive_failures
         from femicid.backfill_jobs j join femicid.news_sources s on s.id = j.source_id
        where j.status in ('queued', 'running') and s.enabled and (j.next_step_at is null or j.next_step_at <= now())
        order by j.last_step_at nulls first, j.created_at
        limit 20`,
    );
    if (!jobs.length) return;
    // One step per job per round, so different sites alternate (no waiting on one host).
    for (const job of jobs) {
      if (steps >= maxSteps || Date.now() >= until) return;
      await backfillStep(ctx, job);
      steps++;
    }
  }
}

// ---------------------------------------------------------------------------
// Processing
// ---------------------------------------------------------------------------

interface CandidateRow {
  id: string;
  origin: "feed" | "manual" | "batch" | "backfill";
  url: string;
  title: string;
  provisional_title: boolean;
  publication_name: string | null;
  published_on: string | null;
  summary: string | null;
  attempts: number;
  incident_group: string | null;
  grouping_locked: boolean;
}

/**
 * Claims queued candidates: newly reported articles before historical ones,
 * then those whose (possibly URL-derived) title names a woman, and
 * alternating between sites (so one site's backlog does not make the run
 * wait on that site's politeness interval).
 */
async function claimCandidates(db: Queryable, limit: number, ids: string[] | null): Promise<CandidateRow[]> {
  const { rows } = await db.query<CandidateRow>(
    `with queued as (
       select id, priority, discovered_at, url,
              case when lower(translate(title, 'ăâîșşțţĂÂÎȘŞȚŢ', 'aaissttAAISSTT'))
                        ~ '\\m(femei|femeia|femeie|femicid|sotia|sotie|sotiei|mama|mamei|fiica|tanara|tinara|batrana|iubita|concubina|partenera|bunica|eleva|studenta|pensionara)\\M'
                   then 0 else 1 end as woman_rank
         from femicid.candidate_articles
        where status = 'queued'
          and (next_attempt_at is null or next_attempt_at <= now())
          and (locked_until is null or locked_until < now())
          and ($2::uuid[] is null or id = any($2::uuid[]))
     ), ranked as (
       select id, priority, woman_rank, discovered_at,
              row_number() over (partition by substring(url from '^https?://([^/]+)') order by priority, woman_rank, discovered_at) as rn
         from queued
        order by priority, woman_rank, discovered_at
        limit 2000
     ), picked as (
       select c.id from femicid.candidate_articles c join ranked r on r.id = c.id
        order by r.priority, r.woman_rank, r.rn, r.discovered_at
        limit $1
        for update of c skip locked
     )
     update femicid.candidate_articles set locked_until = now() + interval '10 minutes'
      where id in (select id from picked)
      returning id, origin, url, title, provisional_title, publication_name, published_on, summary, attempts, incident_group, grouping_locked`,
    [limit, ids],
  );
  return rows;
}

/**
 * Puts the candidate in the incident group of a strongly matching candidate
 * (creating the group if needed). Never merges two existing groups.
 */
async function joinGroup(db: Queryable, id: string, targetId: string): Promise<void> {
  const { rows } = await db.query<{ incident_group: string }>(
    `update femicid.candidate_articles c set incident_group = t.gid
       from (select id, coalesce(incident_group, id) as gid from femicid.candidate_articles
              where id = $2 and not grouping_locked and status = any($3::text[])) t
      where (c.id = $1 or (c.id = t.id and c.incident_group is null))
        and not exists (select 1 from femicid.candidate_articles m where m.incident_group = $1 and m.id <> $1)
      returning c.incident_group`,
    [id, targetId, REVIEWABLE_STATUSES],
  );
  const group = rows[0]?.incident_group;
  if (!group) return;
  // A group with at least one probably relevant article is reviewed as a whole.
  await db.query(
    `update femicid.candidate_articles set status = 'pending_review'
      where incident_group = $1 and status = 'likely_irrelevant'
        and exists (select 1 from femicid.candidate_articles where incident_group = $1 and status = 'pending_review')`,
    [group],
  );
}

/**
 * Publishes the AI's clear "femicide" verdicts, or adds the article to the
 * case it clearly belongs to (owner's choice; see auto-publish.ts). Whatever
 * the publication rules refuse stays in "De analizat".
 */
/**
 * The AI's decision is final, so articles only the rules sorted (AI paused,
 * budget spent earlier, older methodology) go back to the AI on their own as
 * soon as it can be used again; nobody has to sort them by hand.
 */
async function requeueForAi(ctx: RunContext): Promise<void> {
  if (!aiConfigured(ctx.settings) || ctx.settings.aiMaxCallsPerRun <= 0) return;
  const spent = await aiSpendThisMonth(ctx.db);
  const { rows } = await ctx.db.query<{ failing: boolean }>(
    "select exists (select 1 from femicid.ai_usage where outcome = 'error' and occurred_at > now() - interval '6 hours') as failing",
  );
  // Leave a margin of about a hundred analyses; the API failing recently means wait.
  if (rows[0].failing || spent.usd + 0.1 > ctx.settings.aiMonthlyBudgetUsd) return;
  const { rowCount } = await ctx.db.query(
    `update femicid.candidate_articles
        set status = 'queued', priority = 1, attempts = 0, next_attempt_at = null, locked_until = null, last_error = null
      where ${AI_REANALYSIS_WHERE} and (locked_until is null or locked_until < now())`,
  );
  if (rowCount) ctx.log("info", `${formatQuantity(rowCount, QUEUED_ARTICLE_NOUN)} sortate fără AI au fost trimise la analiza AI.`);
}

/** Whether an administrator imported the article as a case on the list of Stop Femicidelor. */
async function isListed(db: Queryable, row: CandidateRow): Promise<boolean> {
  if (row.origin !== "batch" && row.origin !== "manual") return false;
  const { rowCount } = await db.query(
    "select 1 from femicid.audit_logs where action = 'candidate.listed' and entity_type = 'candidate' and entity_id = $1 limit 1",
    [row.id],
  );
  return Boolean(rowCount);
}

async function applyAutoDecision(
  ctx: RunContext,
  id: string,
  title: string,
  auto: Extract<AutoDecision, { kind: "publish" | "associate" }>,
  listedUrl: string | null,
): Promise<void> {
  try {
    const view = await getIncident(id);
    if (!view) return;
    let caseId: string;
    if (auto.kind === "publish") {
      const result = await approveIncident(AI_ACTOR, id, view.token, "publish");
      caseId = result.caseId;
      if (result.published) ctx.autoPublished++;
      // Later articles about the same incident in this run match the case, not the article.
      for (const t of ctx.targets ?? []) {
        if (t.kind === "candidate" && view.members.some((m) => m.id === t.id)) Object.assign(t, { kind: "case", id: result.caseId });
      }
    } else {
      caseId = auto.caseId;
      await associateIncident(AI_ACTOR, id, view.token, caseId, auto.reason);
      ctx.autoAssociated++;
      if (await restoreIfWithdrawnByAi(AI_ACTOR, caseId)) ctx.autoPublished++;
    }
    if (listedUrl && (await publishListedCase(AI_ACTOR, caseId, listedUrl))) ctx.autoPublished++;
  } catch (error) {
    if (!(error instanceof AdminError)) console.error(error);
    const why = error instanceof AdminError ? error.message : "eroare neașteptată";
    ctx.log("warn", `„${truncate(title, 120)}” nu a putut fi publicat automat (${why}); rămâne la „De analizat”.`);
  }
}

function incidentSummary(t: DuplicateTarget): IncidentSummary {
  return { id: t.id, title: t.title, county: t.countyCode, incidentDate: t.incidentDate, locality: t.locality, ages: t.ages, relationship: t.relationship };
}

async function processCandidate(ctx: RunContext, row: CandidateRow): Promise<void> {
  const db = ctx.db;
  const attempts = row.attempts + 1;
  /** Back in the queue, at once or after a pause, without counting an attempt. */
  const putBack = (seconds: number | null) =>
    db.query(
      "update femicid.candidate_articles set locked_until = null, attempts = $2, next_attempt_at = now() + make_interval(secs => $3) where id = $1",
      [row.id, row.attempts, seconds],
    );
  if (ctx.aiPaused) {
    // The AI cannot be used for the rest of this run: the article waits.
    await putBack(null);
    return;
  }
  // Counted as a failed attempt until it ends well (see the top of this file).
  await db.query("update femicid.candidate_articles set attempts = $2, next_attempt_at = now() + make_interval(mins => $3) where id = $1", [
    row.id,
    attempts,
    retryDelayMinutes(attempts),
  ]);
  try {
    if (attempts > MAX_ATTEMPTS) throw new TransientError("Articolul a oprit colectarea de mai multe ori.");
    const fetched = await fetchArticlePage(row.url, ctx.policy, () => ctx.fetches++);
    if (fetched.status === "deferred" && "seconds" in fetched) {
      await putBack(fetched.seconds);
      return;
    }
    // Found automatically, the article is credited to the site of its link (see linkSource).
    const found = row.origin === "feed" || row.origin === "backfill";
    if (found && "finalUrl" in fetched && fetched.finalUrl && !isSameSite(fetched.finalUrl, row.url)) {
      throw new FetchError("invalid_url", "Adresa articolului duce la alt site.");
    }
    const page = "page" in fetched ? fetched.page : null;
    const keepTitle = found && !row.provisional_title;
    const title = keepTitle ? row.title : truncate(page?.title || row.title, 500);
    const provisional = !keepTitle && !page?.title;
    const summary = row.summary ?? (page?.description ? truncate(page.description, 600) : null);
    const publicationName = row.publication_name ?? (page?.siteName ? truncate(page.siteName, 200) : new URL(row.url).host);
    const publishedOn = row.published_on ?? (page?.publishedAt ? bucharestDate(page.publishedAt) : null);
    const material: SourceMaterial = { title, summary, text: page?.text ?? "" };
    const hash = contentHash(material);

    const analysis = await analyzeMaterial(ctx, { id: row.id, url: row.url, publicationName, publishedOn }, material, hash);
    if (analysis === "deferred") {
      // Headed for the AI, but this run used its AI calls: the next run analyses it.
      await putBack(null);
      return;
    }
    // Fetching and analysis run in parallel lanes; decisions run one at a
    // time, so two reports of the same new incident never become two cases.
    await ctx.serial(async () => {
      ctx.targets ??= await loadTargets(db);
      const listed = analysis.method === "anthropic" && (await isListed(db, row));
      if (listed) analysis.extraction = withCounty(asListed(analysis.extraction), title);
      const facts = {
        title,
        countyCode: analysis.extraction.county,
        incidentDate: analysis.extraction.incident_date,
        locality: analysis.extraction.locality,
        ages: analysis.extraction.victims.map((v) => v.age),
        relationship: analysis.extraction.perpetrator_relationship,
        reportedOn: publishedOn,
      };
      const duplicates = findDuplicates(facts, ctx.targets.filter((t) => !(t.kind === "candidate" && t.id === row.id)));
      // After the comparison on purpose: a date worked out by a rule must not hide a recorded case.
      analysis.extraction = withStatedDate(analysis.extraction, material, publishedOn, ctx.today);
      if (listed) analysis.extraction = datedByReport(analysis.extraction, publishedOn, ctx.coverageStart);
      let auto = autoDecision(analysis.extraction, analysis.method, duplicates, ctx.coverageStart, listed);
      if (auto.kind === "compare" || auto.kind === "publish") {
        // Before a new case is published, the AI compares the report with the
        // recorded cases it could be about: the ones it resembles, then others
        // of the same county (newspapers differ on many details of one killing).
        const similar = [...(auto.kind === "compare" ? auto.caseIds : []), ...casesToCompare(facts, ctx.targets)];
        const ids = [...new Set(similar)].slice(0, COMPARED_CASES);
        auto = noCaseDecision(analysis.extraction, ctx.coverageStart, listed);
        if (ids.length) {
          const contexts = await caseContexts(db, ids);
          const byId = new Map(ctx.targets.filter((t) => t.kind === "case").map((t) => [t.id, t]));
          const records = ids.map((id) => {
            const context = contexts.get(id) ?? null;
            return { ...incidentSummary(byId.get(id)!), reportedOn: context?.reportedOn ?? null, context };
          });
          const report: IncidentSummary = {
            ...incidentSummary({ ...facts, kind: "candidate", id: row.id }),
            reportedOn: publishedOn,
            context: {
              url: row.url,
              otherHeadlines: [],
              summary,
              reasons: [analysis.extraction.classification_reason],
              quotes: tellingQuotes(analysis.extraction),
              text: page?.text || null,
            },
          };
          // Without an answer nothing is merged: the report is treated as a new incident.
          const answer = await compareIncident(ctx, row.id, report, records);
          if (answer?.sameAs) auto = { kind: "associate", caseId: answer.sameAs, reason: answer.reason };
        }
      }
      if (auto.kind === "reject") {
        // The AI's decision is final (owner's choice): the article is rejected
        // automatically, with the AI's reason, and never reaches the review
        // lists. It stays listed under "Respinse" with its analysis.
        // The rule-based analyser alone never rejects anything.
        await db.query(
          `update femicid.candidate_articles set
             status = 'rejected', rejection_reason = $2, reviewed_by = null, reviewed_at = now(),
             fetch_status = $3, title = $4, summary = $5, publication_name = $6, published_on = $7,
             content_hash = $8, extraction = $9, extraction_method = $10, methodology_version = $11, ai_model = $12,
             analysis_notes = $13, analyzed_at = now(), duplicate_matches = '[]'::jsonb, last_error = null, attempts = 0,
             locked_until = null, next_attempt_at = null, run_id = coalesce($14, run_id), provisional_title = $15
           where id = $1 and status = 'queued'`,
          [
            row.id,
            truncate(`Respins automat de analiza AI: ${auto.reason}`, 500),
            fetched.status,
            title,
            summary,
            publicationName,
            publishedOn,
            hash,
            JSON.stringify(analysis.extraction),
            analysis.method,
            METHODOLOGY_VERSION,
            analysis.model,
            analysis.notes ? truncate(analysis.notes, 1000) : null,
            ctx.runId,
            provisional,
          ],
        );
        ctx.counters.candidatesAnalyzed++;
        ctx.aiRejected++;
        return;
      }
      const status = analysis.extraction.classification === "not_relevant" ? "likely_irrelevant" : "pending_review";
      const strongCase = duplicates.find((d) => d.kind === "case" && d.strong)?.id ?? null;
      await db.query(
        `update femicid.candidate_articles set
           status = $2, fetch_status = $3, title = $4, summary = $5, publication_name = $6, published_on = $7,
           content_hash = $8, extraction = $9, extraction_method = $10, methodology_version = $11, ai_model = $12,
           analysis_notes = $13, analyzed_at = now(), duplicate_matches = $14, last_error = null, attempts = 0,
           locked_until = null, next_attempt_at = null, run_id = coalesce($15, run_id),
           provisional_title = $16, suggested_case_id = $17
         where id = $1 and status = 'queued'`,
        [
          row.id,
          status,
          fetched.status,
          title,
          summary,
          publicationName,
          publishedOn,
          hash,
          JSON.stringify(analysis.extraction),
          analysis.method,
          METHODOLOGY_VERSION,
          analysis.model,
          analysis.notes ? truncate(analysis.notes, 1000) : null,
          JSON.stringify(duplicates),
          ctx.runId,
          provisional,
          strongCase,
        ],
      );
      // Show the match on the other article too (it was analysed earlier).
      for (const d of duplicates.filter((m) => m.kind === "candidate")) {
        const reverse = { ...d, kind: "candidate" as const, id: row.id, title: truncate(title, 300) };
        await db.query(
          `update femicid.candidate_articles
              set duplicate_matches = (
                select coalesce(jsonb_agg(m order by (m->>'score')::numeric desc), '[]'::jsonb)
                  from (select $3::jsonb as m
                        union all select m from jsonb_array_elements(duplicate_matches) m where m->>'id' <> $2
                        limit 5) x)
            where id = $1 and status = any($4::text[])`,
          [d.id, row.id, JSON.stringify(reverse), REVIEWABLE_STATUSES],
        );
      }
      // Strong matches about the same incident are grouped for a single review.
      const strongCandidate = duplicates.find((d) => d.kind === "candidate" && d.strong);
      if (strongCandidate && !row.grouping_locked && !row.incident_group) await joinGroup(db, row.id, strongCandidate.id);
      ctx.targets.push(candidateTarget(row.id, title, publishedOn, analysis.extraction));
      ctx.counters.candidatesAnalyzed++;
      if (auto.kind === "publish" || auto.kind === "associate") await applyAutoDecision(ctx, row.id, title, auto, listed ? row.url : null);
    });
  } catch (error) {
    const permanent = error instanceof FetchError && (error.code === "invalid_url" || error.code === "blocked_address");
    const known = error instanceof FetchError || error instanceof TransientError;
    if (!known) console.error(error);
    const message = known ? error.message : "Eroare neașteptată la procesarea articolului.";
    const failed = permanent || attempts >= MAX_ATTEMPTS;
    ctx.counters.failures++;
    ctx.log(failed ? "error" : "warn", `${truncate(row.url, 120)}: ${message}${failed ? " (abandonat)" : " (se va reîncerca)"}`);
    await db.query(
      `update femicid.candidate_articles set attempts = $2, last_error = $3, locked_until = null,
         status = case when $4 then 'failed' else status end,
         next_attempt_at = case when $4 then null else now() + make_interval(mins => $5) end
       where id = $1`,
      [row.id, attempts, truncate(message, 1000), failed, retryDelayMinutes(attempts)],
    );
  }
}

/** Processes a claimed batch in parallel lanes, one lane per host. */
async function processBatch(ctx: RunContext, batch: CandidateRow[]): Promise<void> {
  const byHost = new Map<string, CandidateRow[]>();
  for (const row of batch) {
    let host = row.url;
    try {
      host = new URL(row.url).host;
    } catch {
      // An invalid URL fails in fetchArticlePage; it gets a lane of its own.
    }
    byHost.set(host, [...(byHost.get(host) ?? []), row]);
  }
  const lanes = [...byHost.values()];
  const worker = async () => {
    for (let lane = lanes.shift(); lane; lane = lanes.shift()) {
      for (const row of lane) {
        if (Date.now() > ctx.deadline || ctx.fetches >= ctx.settings.maxFetchesPerRun) {
          await ctx.db.query("update femicid.candidate_articles set locked_until = null where id = $1", [row.id]);
          continue;
        }
        await processCandidate(ctx, row);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(analysisLanes(), lanes.length) }, worker));
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

export interface RunOptions {
  trigger: RunTrigger;
  triggeredBy: string | null;
  /** Check feeds (default true). */
  discover?: boolean;
  /** Restrict processing to these candidates (manual import). */
  candidateIds?: string[];
  /** Restrict discovery to this source and check it even if not due. */
  sourceId?: string;
}

function emptySummary(status: RunStatus, message: string): RunSummary {
  return { runId: null, status, message, sourcesChecked: 0, itemsSeen: 0, candidatesCreated: 0, candidatesAnalyzed: 0, aiCalls: 0, failures: 0, estimatedCostUsd: 0, aiStopped: false };
}

export async function runSync(options: RunOptions): Promise<RunSummary> {
  const pool = getPool();
  const settings = await readIngestionSettings(pool);
  if (options.trigger === "schedule" && !settings.scheduleEnabled) {
    return emptySummary("skipped", "Sincronizarea programată este oprită din setări.");
  }
  const runId = await startRun(options.trigger, options.triggeredBy);
  if (!runId) return emptySummary("skipped", "O altă sincronizare este în desfășurare.");
  try {
    const ctx: RunContext = {
      db: pool,
      runId,
      settings,
      today: todayInBucharest(),
      aiCalls: 0,
      aiCostUsd: 0,
      policy: new HostPolicy(pool, settings.minHostIntervalSeconds),
      deadline: Date.now() + maxRunMs(),
      fetches: 0,
      counters: { sourcesChecked: 0, itemsSeen: 0, candidatesCreated: 0, candidatesAnalyzed: 0, failures: 0 },
      lines: [],
      targets: null,
      backfillSteps: 0,
      aiRejected: 0,
      autoPublished: 0,
      autoAssociated: 0,
      coverageStart: null,
      manual: Boolean(options.candidateIds),
      aiPaused: null,
      serial: makeSerial(),
      log(level, message) {
        if (this.lines.length < MAX_LOG) this.lines.push({ at: new Date().toISOString(), level, message: truncate(message, 300) });
      },
    };

    let status: RunStatus = "succeeded";
    try {
      if (options.discover !== false && !options.candidateIds) {
        const { rows: sources } = await pool.query<SourceRow>(
          `select id, name, kind, feed_url, homepage_url, link_pattern, poll_interval_hours, max_items_per_run, consecutive_failures, etag, last_modified, last_success_at
             from femicid.news_sources
            where enabled and ($1::uuid is null or id = $1::uuid)
              and ($1::uuid is not null or (monitor and (next_check_at is null or next_check_at <= now())))
            order by next_check_at nulls first
            limit 100`,
          [options.sourceId ?? null],
        );
        for (const source of sources) {
          if (Date.now() > ctx.deadline) {
            ctx.log("warn", "Timpul alocat rulării s-a încheiat; restul surselor vor fi verificate data viitoare.");
            break;
          }
          await discoverSource(ctx, source);
        }
      }

      if (!options.candidateIds && ctx.settings.discoveryFilter === "strict") await pruneQueue(ctx);

      // Historical backfill gets at most 40% of the run, so new reports are always processed.
      if (options.discover !== false && !options.candidateIds && !options.sourceId && settings.maxBackfillStepsPerRun > 0) {
        await runBackfill(ctx, settings.maxBackfillStepsPerRun, Math.min(ctx.deadline, Date.now() + maxRunMs() * 0.4));
        if (ctx.backfillSteps) ctx.log("info", `Arhivă istorică: ${ctx.backfillSteps} pași efectuați.`);
      }

      const { rows: coverage } = await pool.query<{ coverage_start: string | null }>(
        "select coverage_start::text as coverage_start from femicid.dataset_settings limit 1",
      );
      ctx.coverageStart = coverage[0]?.coverage_start ?? null;
      const corrected = options.candidateIds || options.sourceId ? null : await applyCorrections();
      if (corrected?.withdrawn) ctx.log("info", `Retrase de pe site la cererea administratorului: ${formatQuantity(corrected.withdrawn, CASE_NOUN)}.`);
      if (corrected?.counties) ctx.log("info", `Județ completat la cererea administratorului: ${formatQuantity(corrected.counties, CASE_NOUN)}.`);
      if (!options.candidateIds) await requeueForAi(ctx);
      const counties = options.candidateIds || options.sourceId ? null : await fillMissingCounties(Math.min(ctx.deadline, Date.now() + COUNTY_PASS_MS));
      if (counties && counties.filled + counties.left > 0) {
        ctx.log("info", `Județ completat din orașul numit în articole: ${formatQuantity(counties.filled, CASE_NOUN)}. Rămase fără județ: ${counties.left}.`);
      }

      while (ctx.fetches < settings.maxFetchesPerRun && Date.now() < ctx.deadline && !ctx.aiPaused) {
        const batch = await claimCandidates(pool, Math.min(20, settings.maxFetchesPerRun - ctx.fetches), options.candidateIds ?? null);
        if (!batch.length) break;
        await processBatch(ctx, batch);
        // Deferred rows stay queued; stop when nothing in this batch could advance.
        if (options.candidateIds) break;
      }
      const merges = options.candidateIds || options.sourceId ? null : await recheckDistantMerges(ctx, Math.min(ctx.deadline, Date.now() + MERGE_PASS_MS));
      if (merges) {
        ctx.log(
          "info",
          `Cazuri unite cu relatări la luni distanță: ${merges.checked} verificate din nou, ${merges.separated} separate, ${merges.left} rămase` +
            `${merges.unread ? `, ${merges.unread} cu articole care nu s-au putut citi (se reîncearcă mâine)` : ""}.`,
        );
      }
      const separatedCounties = options.candidateIds || options.sourceId ? 0 : await fillSeparatedCounties();
      if (separatedCounties) ctx.log("info", `Județ completat la cazurile separate: ${formatQuantity(separatedCounties, CASE_NOUN)}.`);
      const definition =
        options.candidateIds || options.sourceId ? null : await checkPublishedDefinition(ctx, Math.min(ctx.deadline, Date.now() + DEFINITION_PASS_MS));
      if (definition) {
        ctx.log(
          "info",
          `Verificare după definiția femicidului: ${formatQuantity(definition.checked, CASE_NOUN)} verificate, ${definition.withdrawn} retrase de pe site, ` +
            `${definition.victimsCorrected} cu numărul de victime corectat, ${definition.unclear} neclare (păstrate), ${definition.left} rămase pentru rulările următoare.`,
        );
      }
      if (ctx.aiPaused) {
        ctx.log(ctx.aiPaused === AI_RUN_LIMIT_REASON ? "info" : "warn", `Analiza AI este în pauză până la rularea următoare: ${ctx.aiPaused} Articolele rămân în coadă.`);
      }

      if (ctx.aiRejected) ctx.log("info", `Analiza AI: ${formatQuantity(ctx.aiRejected, QUEUED_ARTICLE_NOUN)} fără legătură cu un femicid, respinse automat.`);
      if (ctx.autoPublished) ctx.log("info", `Analiza AI: ${formatQuantity(ctx.autoPublished, CASE_NOUN)} publicate automat.`);
      if (ctx.autoAssociated) ctx.log("info", `Analiza AI: ${formatQuantity(ctx.autoAssociated, QUEUED_ARTICLE_NOUN)} adăugate automat la cazuri existente.`);
      if (corrected?.withdrawn || corrected?.counties || ctx.autoPublished || ctx.autoAssociated || counties?.filled || merges?.separated || separatedCounties || definition?.checked) {
        try {
          revalidateTag(PUBLIC_DATA_TAG, "max");
        } catch {
          // Outside a Next.js request (tests, scripts): public pages refresh within hours.
        }
      }
      await cleanup(pool);
      if (ctx.counters.failures > 0) status = "partial";
    } catch (error) {
      console.error(error);
      ctx.log("error", "Rularea a fost întreruptă de o eroare neașteptată.");
      status = "failed";
    }

    const c = ctx.counters;
    await pool.query(
      `update femicid.ingestion_runs set finished_at = now(), status = $2, sources_checked = $3, items_seen = $4,
         candidates_created = $5, candidates_analyzed = $6, ai_calls = $7, failures = $8, estimated_cost_usd = $9, log = $10
       where id = $1`,
      [ctx.runId, status, c.sourcesChecked, c.itemsSeen, c.candidatesCreated, c.candidatesAnalyzed, ctx.aiCalls, c.failures, ctx.aiCostUsd, JSON.stringify(ctx.lines)],
    );
    return {
      runId: ctx.runId,
      status,
      message: status === "succeeded" ? "Sincronizare încheiată." : status === "partial" ? "Sincronizare încheiată cu erori." : "Sincronizarea a eșuat.",
      ...c,
      aiCalls: ctx.aiCalls,
      estimatedCostUsd: ctx.aiCostUsd,
      aiStopped: Boolean(ctx.aiPaused) && ctx.aiPaused !== AI_RUN_LIMIT_REASON,
    };
  } finally {
    await closeRun(runId);
  }
}

/**
 * Retention: feed history after 90 days, rejected candidates after 12 months, failed ones after 90 days,
 * visitors' messages after 12 months, and the counters against too many attempts after a day.
 */
async function cleanup(db: Queryable): Promise<void> {
  await deleteOldMessages(db);
  await db.query("delete from femicid.rate_limits where window_started_at < now() - interval '1 day'");
  await db.query("delete from femicid.feed_items_seen where first_seen_at < now() - interval '90 days'");
  await db.query(
    `delete from femicid.candidate_articles
      where (status = 'rejected' and coalesce(reviewed_at, updated_at) < now() - interval '12 months')
         or (status = 'failed' and updated_at < now() - interval '90 days')`,
  );
}

export type { IngestionSettings };
