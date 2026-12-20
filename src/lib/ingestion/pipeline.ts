import "server-only";
import { createHash } from "node:crypto";
import type pg from "pg";
import { getPool, type Queryable } from "@/lib/db/pool";
import { todayInBucharest } from "@/lib/formatting/dates";
import { normalizeArticleUrl } from "@/lib/admin/urls";
import { analyzeMaterial, type AnalysisContext } from "./analyze";
import { findDuplicates, type DuplicateTarget } from "./dedup";
import { METHODOLOGY_VERSION, readExtraction, type SourceMaterial } from "./extraction";
import { FeedParseError, parseFeed } from "./feeds";
import { decodeText, FetchError, safeFetch, userAgent } from "./fetcher";
import { matchesTopic } from "./heuristic";
import { HostPolicy } from "./host-policy";
import { extractArticlePage, type ArticlePage } from "./html";
import { isAllowedByRobots } from "./robots";
import { readIngestionSettings, type IngestionSettings } from "./settings";
import { truncate } from "./text";

/**
 * Synchronization: discovers new articles in the configured feeds, then
 * fetches and analyses queued candidates. Runs never overlap (a PostgreSQL
 * advisory lock), are bounded in time and in the number of requests, and
 * are recorded in femicid.ingestion_runs. Candidates only ever reach the
 * review queue: nothing here creates or publishes a case.
 */

const LOCK_KEY = 4_120_261_221; // arbitrary constant for pg_try_advisory_lock
export const MAX_ATTEMPTS = 5;
const MAX_LOG = 200;

export type RunTrigger = "schedule" | "manual" | "import";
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
}

class TransientError extends Error {}

function maxRunMs(): number {
  const seconds = Number(process.env.FEMICID_SYNC_MAX_SECONDS ?? 240);
  return (Number.isFinite(seconds) && seconds >= 10 ? Math.min(seconds, 900) : 240) * 1000;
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
    }>(
      `select c.id, c.county_code, c.incident_date, c.locality, c.perpetrator_relationship,
              coalesce(c.display_title, pa.title,
                (select a.title from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id
                  where ca.case_id = c.id order by a.published_on limit 1)) as title,
              (select array_agg(v.age order by v.position) from femicid.victims v where v.case_id = c.id) as ages
         from femicid.cases c
         left join femicid.articles pa on pa.id = c.primary_article_id
        where c.workflow_status <> 'merged'
        order by c.updated_at desc
        limit 3000`,
    ),
    db.query<{ id: string; title: string; extraction: unknown }>(
      `select id, title, extraction from femicid.candidate_articles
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
  }));
  for (const c of candidates.rows) {
    const e = readExtraction(c.extraction);
    if (!e) continue;
    targets.push(candidateTarget(c.id, c.title, e));
  }
  return targets;
}

function candidateTarget(id: string, title: string, e: NonNullable<ReturnType<typeof readExtraction>>): DuplicateTarget {
  return {
    kind: "candidate",
    id,
    title,
    countyCode: e.county,
    incidentDate: e.incident_date,
    locality: e.locality,
    ages: e.victims.map((v) => v.age),
    relationship: e.perpetrator_relationship,
  };
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

interface SourceRow {
  id: string;
  name: string;
  feed_url: string;
  poll_interval_hours: number;
  max_items_per_run: number;
  consecutive_failures: number;
  etag: string | null;
  last_modified: string | null;
}

/** True when the URL already exists as a case article or a candidate. */
async function urlKnown(db: Queryable, url: string): Promise<boolean> {
  const { rowCount } = await db.query(
    "select 1 from femicid.articles where url = $1 union all select 1 from femicid.candidate_articles where url = $1 limit 1",
    [url],
  );
  return (rowCount ?? 0) > 0;
}

async function discoverSource(ctx: RunContext, source: SourceRow): Promise<void> {
  const db = ctx.db;
  ctx.counters.sourcesChecked++;
  try {
    const feedUrl = new URL(source.feed_url);
    const rules = await ctx.policy.robotsFor(feedUrl);
    if (!isAllowedByRobots(rules, feedUrl.pathname + feedUrl.search)) {
      throw new TransientError("Fișierul robots.txt al site-ului nu permite citirea acestui flux.");
    }
    const defer = await ctx.policy.waitTurn(feedUrl, rules);
    if (defer) {
      await db.query("update femicid.news_sources set next_check_at = now() + make_interval(secs => $2) where id = $1", [source.id, defer]);
      return;
    }
    const headers: Record<string, string> = { "user-agent": userAgent() };
    if (source.etag) headers["if-none-match"] = source.etag;
    if (source.last_modified) headers["if-modified-since"] = source.last_modified;
    const result = await safeFetch(source.feed_url, {
      accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8",
      maxBytes: 5_000_000,
      timeoutMs: 20_000,
      headers,
    });

    let created = 0;
    if (result.status === 200) {
      const feed = parseFeed(decodeText(result));
      for (const item of feed.items.slice(0, source.max_items_per_run)) {
        const normalized = normalizeArticleUrl(item.url);
        if (!normalized.ok) continue;
        const { rowCount: fresh } = await db.query(
          "insert into femicid.feed_items_seen (source_id, url) values ($1, $2) on conflict do nothing",
          [source.id, normalized.url],
        );
        if (!fresh) continue;
        ctx.counters.itemsSeen++;
        if (!matchesTopic(`${item.title}\n${item.summary ?? ""}`)) continue;
        if (await urlKnown(db, normalized.url)) continue;
        const { rowCount } = await db.query(
          `insert into femicid.candidate_articles (source_id, origin, url, title, publication_name, published_on, summary, run_id)
           values ($1, 'feed', $2, $3, $4, $5, $6, $7) on conflict (url) do nothing`,
          [
            source.id,
            normalized.url,
            truncate(item.title, 500) || placeholderTitle(normalized.url),
            truncate(source.name, 200),
            item.publishedAt ? bucharestDate(item.publishedAt) : null,
            item.summary ? truncate(item.summary, 600) : null,
            ctx.runId,
          ],
        );
        created += rowCount ?? 0;
      }
    } else if (result.status !== 304) {
      throw new TransientError(`Fluxul a răspuns cu codul HTTP ${result.status}.`);
    }
    ctx.counters.candidatesCreated += created;
    await db.query(
      `update femicid.news_sources set last_checked_at = now(), last_success_at = now(), consecutive_failures = 0,
         last_error = null, etag = $2, last_modified = $3, next_check_at = now() + make_interval(hours => poll_interval_hours)
       where id = $1`,
      [
        source.id,
        result.status === 200 ? (result.headers.etag?.slice(0, 500) ?? null) : source.etag,
        result.status === 200 ? (result.headers["last-modified"]?.slice(0, 200) ?? null) : source.last_modified,
      ],
    );
    ctx.log("info", `${source.name}: ${result.status === 304 ? "fără modificări" : `${created} articole noi în coadă`}.`);
  } catch (error) {
    const message =
      error instanceof TransientError || error instanceof FetchError
        ? error.message
        : error instanceof FeedParseError
          ? "Fluxul nu a putut fi citit (format RSS/Atom invalid)."
          : "Eroare neașteptată la verificarea fluxului.";
    if (!(error instanceof TransientError || error instanceof FetchError || error instanceof FeedParseError)) console.error(error);
    ctx.counters.failures++;
    ctx.log("warn", `${source.name}: ${message}`);
    // Back off: the interval doubles with each consecutive failure (at most 8×).
    await db.query(
      `update femicid.news_sources set last_checked_at = now(), last_error = $2, last_error_at = now(),
         consecutive_failures = consecutive_failures + 1,
         next_check_at = now() + make_interval(hours => poll_interval_hours * least(8, power(2, consecutive_failures)::int))
       where id = $1`,
      [source.id, truncate(message, 1000)],
    );
  }
}

// ---------------------------------------------------------------------------
// Processing
// ---------------------------------------------------------------------------

interface CandidateRow {
  id: string;
  origin: "feed" | "manual" | "batch";
  url: string;
  title: string;
  publication_name: string | null;
  published_on: string | null;
  summary: string | null;
  attempts: number;
}

async function claimCandidates(db: Queryable, limit: number, ids: string[] | null): Promise<CandidateRow[]> {
  const { rows } = await db.query<CandidateRow>(
    `update femicid.candidate_articles set locked_until = now() + interval '10 minutes'
      where id in (
        select id from femicid.candidate_articles
         where status = 'queued'
           and (next_attempt_at is null or next_attempt_at <= now())
           and (locked_until is null or locked_until < now())
           and ($2::uuid[] is null or id = any($2::uuid[]))
         order by discovered_at
         limit $1
         for update skip locked)
      returning id, origin, url, title, publication_name, published_on, summary, attempts`,
    [limit, ids],
  );
  return rows;
}

async function fetchPage(ctx: RunContext, row: CandidateRow): Promise<{ status: "deferred"; seconds: number } | { status: string; page: ArticlePage | null }> {
  const url = new URL(row.url);
  const rules = await ctx.policy.robotsFor(url);
  if (!isAllowedByRobots(rules, url.pathname + url.search)) return { status: "robots_disallowed", page: null };
  const defer = await ctx.policy.waitTurn(url, rules);
  if (defer) return { status: "deferred", seconds: defer };
  ctx.fetches++;
  let result;
  try {
    result = await safeFetch(row.url, {
      accept: "text/html, application/xhtml+xml;q=0.9",
      maxBytes: 3_000_000,
      timeoutMs: 20_000,
      headers: { "user-agent": userAgent(), "accept-language": "ro, en;q=0.5" },
    });
  } catch (error) {
    if (error instanceof FetchError && error.code === "too_large") return { status: "unavailable", page: null };
    throw error;
  }
  if (result.status === 429 || result.status >= 500) throw new TransientError(`Site-ul a răspuns cu codul HTTP ${result.status}.`);
  // 401/403/404/410…: unavailable or restricted. Access restrictions are never bypassed.
  if (result.status >= 300) return { status: "unavailable", page: null };
  if (!/html/i.test(result.headers["content-type"] ?? "")) return { status: "not_html", page: null };
  // A redirect to another site must be allowed by that site's robots.txt too.
  const finalUrl = new URL(result.url);
  if (finalUrl.host !== url.host && !(await ctx.policy.isAllowed(finalUrl))) return { status: "robots_disallowed", page: null };
  const page = extractArticlePage(decodeText(result), result.url);
  // Paywalled content: only the publicly declared metadata is used.
  if (page.accessibleForFree === false) return { status: "metadata_only", page: { ...page, text: "" } };
  return { status: "fetched", page };
}

async function processCandidate(ctx: RunContext, row: CandidateRow): Promise<void> {
  const db = ctx.db;
  try {
    const fetched = await fetchPage(ctx, row);
    if (fetched.status === "deferred" && "seconds" in fetched) {
      await db.query(
        "update femicid.candidate_articles set locked_until = null, next_attempt_at = now() + make_interval(secs => $2) where id = $1",
        [row.id, fetched.seconds],
      );
      return;
    }
    const page = "page" in fetched ? fetched.page : null;
    const title = row.origin === "feed" ? row.title : truncate(page?.title || row.title, 500);
    const summary = row.summary ?? (page?.description ? truncate(page.description, 600) : null);
    const publicationName = row.publication_name ?? (page?.siteName ? truncate(page.siteName, 200) : new URL(row.url).host);
    const publishedOn = row.published_on ?? (page?.publishedAt ? bucharestDate(page.publishedAt) : null);
    const material: SourceMaterial = { title, summary, text: page?.text ?? "" };
    const hash = contentHash(material);

    const analysis = await analyzeMaterial(ctx, { id: row.id, url: row.url, publicationName, publishedOn }, material, hash);
    ctx.targets ??= await loadTargets(db);
    const duplicates = findDuplicates(
      {
        title,
        countyCode: analysis.extraction.county,
        incidentDate: analysis.extraction.incident_date,
        locality: analysis.extraction.locality,
        ages: analysis.extraction.victims.map((v) => v.age),
        relationship: analysis.extraction.perpetrator_relationship,
      },
      ctx.targets.filter((t) => !(t.kind === "candidate" && t.id === row.id)),
    );
    const status = analysis.extraction.classification === "not_relevant" ? "likely_irrelevant" : "pending_review";
    await db.query(
      `update femicid.candidate_articles set
         status = $2, fetch_status = $3, title = $4, summary = $5, publication_name = $6, published_on = $7,
         content_hash = $8, extraction = $9, extraction_method = $10, methodology_version = $11, ai_model = $12,
         analysis_notes = $13, analyzed_at = now(), duplicate_matches = $14, last_error = null,
         locked_until = null, next_attempt_at = null, run_id = coalesce($15, run_id)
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
          where id = $1 and status in ('pending_review', 'needs_verification', 'saved', 'likely_irrelevant')`,
        [d.id, row.id, JSON.stringify(reverse)],
      );
    }
    ctx.targets.push(candidateTarget(row.id, title, analysis.extraction));
    ctx.counters.candidatesAnalyzed++;
  } catch (error) {
    const permanent = error instanceof FetchError && (error.code === "invalid_url" || error.code === "blocked_address");
    const known = error instanceof FetchError || error instanceof TransientError;
    if (!known) console.error(error);
    const message = known ? error.message : "Eroare neașteptată la procesarea articolului.";
    const attempts = row.attempts + 1;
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
  return { runId: null, status, message, sourcesChecked: 0, itemsSeen: 0, candidatesCreated: 0, candidatesAnalyzed: 0, aiCalls: 0, failures: 0, estimatedCostUsd: 0 };
}

export async function runSync(options: RunOptions): Promise<RunSummary> {
  const pool = getPool();
  const lockClient: pg.PoolClient = await pool.connect();
  let locked = false;
  try {
    const { rows: lock } = await lockClient.query<{ ok: boolean }>("select pg_try_advisory_lock($1) as ok", [LOCK_KEY]);
    locked = lock[0].ok;
    if (!locked) return emptySummary("skipped", "O altă sincronizare este în desfășurare.");

    const settings = await readIngestionSettings(pool);
    if (options.trigger === "schedule" && !settings.scheduleEnabled) {
      return emptySummary("skipped", "Sincronizarea programată este oprită din setări.");
    }
    // Holding the lock means no run is active: any "running" row is stale.
    await pool.query("update femicid.ingestion_runs set status = 'failed', finished_at = now() where status = 'running'");
    const { rows: run } = await pool.query<{ id: string }>(
      "insert into femicid.ingestion_runs (trigger, triggered_by) values ($1, $2) returning id",
      [options.trigger, options.triggeredBy],
    );
    const ctx: RunContext = {
      db: pool,
      runId: run[0].id,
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
      log(level, message) {
        if (this.lines.length < MAX_LOG) this.lines.push({ at: new Date().toISOString(), level, message: truncate(message, 300) });
      },
    };

    let status: RunStatus = "succeeded";
    try {
      if (options.discover !== false && !options.candidateIds) {
        const { rows: sources } = await pool.query<SourceRow>(
          `select id, name, feed_url, poll_interval_hours, max_items_per_run, consecutive_failures, etag, last_modified
             from femicid.news_sources
            where enabled and ($1::uuid is null or id = $1::uuid)
              and ($1::uuid is not null or next_check_at is null or next_check_at <= now())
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

      while (ctx.fetches < settings.maxFetchesPerRun && Date.now() < ctx.deadline) {
        const batch = await claimCandidates(pool, Math.min(10, settings.maxFetchesPerRun - ctx.fetches), options.candidateIds ?? null);
        if (!batch.length) break;
        for (const row of batch) {
          if (Date.now() > ctx.deadline || ctx.fetches >= settings.maxFetchesPerRun) {
            await pool.query("update femicid.candidate_articles set locked_until = null where id = $1", [row.id]);
            continue;
          }
          await processCandidate(ctx, row);
        }
        // Deferred rows stay queued; stop when nothing in this batch could advance.
        if (options.candidateIds) break;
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
    };
  } finally {
    if (locked) await lockClient.query("select pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    lockClient.release();
  }
}

/** Retention: feed history after 90 days, rejected candidates after 12 months, failed ones after 90 days. */
async function cleanup(db: Queryable): Promise<void> {
  await db.query("delete from femicid.feed_items_seen where first_seen_at < now() - interval '90 days'");
  await db.query(
    `delete from femicid.candidate_articles
      where (status = 'rejected' and coalesce(reviewed_at, updated_at) < now() - interval '12 months')
         or (status = 'failed' and updated_at < now() - interval '90 days')`,
  );
}

export type { IngestionSettings };
