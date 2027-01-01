import "server-only";
import { gunzipSync } from "node:zlib";
import { parse } from "node-html-parser";
import type { Queryable } from "@/lib/db/pool";
import { normalizeArticleUrl } from "@/lib/admin/urls";
import { parseSitemap, robotsSitemaps, sitemapDateHint, type ParsedSitemap } from "./discovery";
import { FeedParseError, parseFeed } from "./feeds";
import { decodeText, FetchError, safeFetch, userAgent } from "./fetcher";
import { matchesTopic } from "./heuristic";
import { HostPolicy } from "./host-policy";
import { isAllowedByRobots } from "./robots";
import type { SourceFields } from "./sources";
import { collapse, decodeEntities, truncate } from "./text";
import { TimeLimitError, withTimeLimit } from "./time-limit";

/**
 * Source detection: from a site's address, finds its RSS/Atom feeds (HTML
 * autodiscovery, then common paths), its sitemaps (robots.txt "Sitemap:"
 * lines, then /sitemap.xml) and whether robots.txt lets FemicidBot read
 * them. It makes a handful of requests, with pauses, and stores nothing:
 * the caller turns the report into sources.
 */

export interface DetectedFeed {
  url: string;
  title: string | null;
  items: number;
  newest: string | null;
  /** Items whose title or summary already matches the topic filter (broad). */
  relevant: number;
}

export interface DetectedSitemap {
  url: string;
  kind: ParsedSitemap["kind"];
  children: number;
  entries: number;
  /** Child sitemaps are organized by date (good for historical backfill). */
  dated: boolean;
  news: boolean;
}

export interface DetectionReport {
  siteUrl: string;
  name: string | null;
  robots: "ok" | "missing" | "unreachable";
  homepageAllowed: boolean;
  feeds: DetectedFeed[];
  sitemaps: DetectedSitemap[];
  problems: string[];
}

class Deferred extends Error {}

/**
 * Feeds and sitemaps must be published by the site itself (its host or a
 * subdomain of it). A feed on another host, such as a third-party proxy or
 * feed generator that scrapes the site, would sidestep the publisher's
 * robots.txt and terms, so it is never used.
 */
export function isOnSite(url: string, site: URL): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  const domain = site.hostname.toLowerCase().replace(/^www\./, "");
  return host === domain || host.endsWith(`.${domain}`);
}

/** The same site, whichever of its addresses each one uses ("m.", "www.", "rss.", none). */
export function isSameSite(a: string, b: string): boolean {
  return URL.canParse(a) && URL.canParse(b) && (isOnSite(a, new URL(b)) || isOnSite(b, new URL(a)));
}

/** Longest time for reading one feed, sitemap or list; the largest ones take a few seconds. */
export const DOCUMENT_READING_MS = 20_000;

const COMMON_FEED_PATHS = ["/feed", "/rss", "/rss.xml", "/feed.xml"];
const COMMON_SITEMAP_PATHS = ["/sitemap.xml", "/sitemap_index.xml"];
// A one-off check of a few addresses; robots.txt Crawl-delay still applies when longer.
const DETECTION_INTERVAL_SECONDS = 2;

export async function detectSource(db: Queryable, rawUrl: string): Promise<DetectionReport> {
  const normalized = normalizeArticleUrl(rawUrl);
  if (!normalized.ok) throw new FetchError("invalid_url", normalized.error);
  const policy = new HostPolicy(db, DETECTION_INTERVAL_SECONDS);
  const report: DetectionReport = { siteUrl: normalized.url, name: null, robots: "unreachable", homepageAllowed: false, feeds: [], sitemaps: [], problems: [] };

  const get = async (url: string, accept: string) => {
    const target = new URL(url);
    const rules = await policy.robotsFor(target);
    if (!isAllowedByRobots(rules, target.pathname + target.search)) return null;
    if (await policy.waitTurn(target, rules)) throw new Deferred();
    const result = await safeFetch(url, { accept, maxBytes: 10_000_000, timeoutMs: 20_000, headers: { "user-agent": userAgent(), "accept-language": "ro" } });
    if (result.body[0] === 0x1f && result.body[1] === 0x8b) result.body = gunzipSync(result.body, { maxOutputLength: 50_000_000 });
    return result;
  };

  try {
    let home = new URL(normalized.url);
    const rules = await policy.robotsFor(home);
    const { rows } = await db.query<{ robots_txt: string | null; robots_status: DetectionReport["robots"] | null }>(
      "select robots_txt, robots_status from femicid.fetch_hosts where host = $1",
      [home.host.toLowerCase()],
    );
    report.robots = rows[0]?.robots_status ?? "unreachable";
    if (report.robots === "unreachable") report.problems.push("Fișierul robots.txt nu a putut fi citit; site-ul este tratat ca interzis până când devine accesibil.");
    report.homepageAllowed = isAllowedByRobots(rules, home.pathname);

    // Feeds announced on the home page.
    const feedUrls = new Set<string>();
    if (report.homepageAllowed) {
      const page = await get(home.toString(), "text/html");
      if (page && page.status === 200) {
        home = new URL(page.url);
        const root = withTimeLimit(DOCUMENT_READING_MS, () => parse(decodeText(page)));
        const siteName = root.querySelector('meta[property="og:site_name"]')?.getAttribute("content") ?? root.querySelector("title")?.textContent ?? null;
        report.name = siteName ? truncate(collapse(decodeEntities(siteName)), 200) || null : null;
        for (const link of root.querySelectorAll('link[rel~="alternate"]')) {
          const type = link.getAttribute("type") ?? "";
          const href = link.getAttribute("href");
          if (href && /(rss|atom)\+xml/i.test(type) && !/comments?/i.test(href)) {
            try {
              feedUrls.add(new URL(href, home).toString());
            } catch {
              // Ignore malformed links.
            }
          }
        }
      } else if (page) {
        report.problems.push(`Pagina principală a răspuns cu codul HTTP ${page.status}.`);
      }
    } else {
      report.problems.push("robots.txt nu permite citirea paginii principale.");
    }
    const offSite = [...feedUrls].filter((u) => !isOnSite(u, home));
    if (offSite.length) report.problems.push(`Fluxuri ignorate, publicate pe alt site decât al publicației: ${offSite.map((u) => new URL(u).host).join(", ")}.`);
    const ownFeeds = [...feedUrls].filter((u) => isOnSite(u, home));
    const tryFeeds = ownFeeds.length ? ownFeeds.slice(0, 3) : COMMON_FEED_PATHS.map((p) => new URL(p, home).toString());
    for (const url of tryFeeds) {
      if (report.feeds.length >= 2) break;
      const res = await get(url, "application/rss+xml, application/atom+xml, application/xml;q=0.9");
      if (!res || res.status !== 200 || !isOnSite(res.url, home)) continue;
      try {
        const feed = withTimeLimit(DOCUMENT_READING_MS, () => parseFeed(decodeText(res)));
        if (!feed.items.length) continue;
        report.feeds.push({
          url: res.url,
          title: feed.title,
          items: feed.items.length,
          newest: feed.items.map((i) => i.publishedAt).filter(Boolean).sort().at(-1) ?? null,
          relevant: feed.items.filter((i) => matchesTopic(`${i.title}\n${i.summary ?? ""}`, "broad")).length,
        });
      } catch (error) {
        if (!(error instanceof FeedParseError)) throw error;
      }
    }

    // Sitemaps declared in robots.txt (or the usual locations).
    const declared = rows[0]?.robots_txt ? robotsSitemaps(rows[0].robots_txt) : [];
    const ownSitemaps = declared.filter((u) => isOnSite(u, home));
    const trySitemaps = (ownSitemaps.length ? ownSitemaps : COMMON_SITEMAP_PATHS.map((p) => new URL(p, home).toString())).slice(0, 3);
    for (const url of trySitemaps) {
      const res = await get(url, "application/xml, text/xml;q=0.9");
      if (!res || res.status !== 200 || !isOnSite(res.url, home)) continue;
      try {
        const map = withTimeLimit(DOCUMENT_READING_MS, () => parseSitemap(decodeText(res)));
        report.sitemaps.push({
          url: res.url,
          kind: map.kind,
          children: map.sitemaps.length,
          entries: map.entries.length,
          dated: map.sitemaps.some((s) => sitemapDateHint(s.url) !== null || s.lastModified !== null),
          news: /news/i.test(res.url) || map.entries.some((e) => !e.provisionalTitle),
        });
      } catch {
        // Not a sitemap.
      }
    }
    if (!report.feeds.length) report.problems.push("Nu a fost găsit niciun flux RSS/Atom.");
    if (!report.sitemaps.length) report.problems.push("Nu a fost găsit niciun fișier sitemap.");
  } catch (error) {
    if (error instanceof Deferred) report.problems.push("Site-ul cere pauze lungi între cereri (Crawl-delay); detectarea va fi reluată mai târziu.");
    else if (error instanceof FetchError || error instanceof TimeLimitError) report.problems.push(error.message);
    else throw error;
  }
  return report;
}

/**
 * Sources to create from a detection report: the best feed for monitoring
 * and a sitemap for history (and for monitoring when there is no feed).
 * Created disabled until an administrator confirms the terms of use.
 */
export function sourcesFromReport(
  report: DetectionReport,
  meta: { name: string; scope: SourceFields["scope"]; countyCode: string | null },
): SourceFields[] {
  const base = {
    homepageUrl: report.siteUrl,
    searchQuery: null,
    linkPattern: null,
    scope: meta.scope,
    countyCode: meta.countyCode,
    enabled: false,
    termsChecked: false,
    notes: null,
  };
  const out: SourceFields[] = [];
  const feed = [...report.feeds].sort((a, b) => b.items - a.items)[0];
  if (feed) {
    out.push({ ...base, name: meta.name, kind: "rss", feedUrl: feed.url, monitor: true, pollIntervalHours: meta.scope === "national" ? 1 : 3, maxItemsPerRun: 100 });
  }
  const sitemap =
    report.sitemaps.find((s) => s.kind === "index" && s.dated) ??
    report.sitemaps.find((s) => s.kind === "index") ??
    report.sitemaps.find((s) => s.news) ??
    report.sitemaps[0];
  if (sitemap) {
    out.push({
      ...base,
      name: feed ? `${meta.name} (arhivă)` : meta.name,
      kind: "sitemap",
      feedUrl: sitemap.url,
      monitor: !feed,
      pollIntervalHours: 6,
      maxItemsPerRun: 200,
    });
  }
  return out;
}
