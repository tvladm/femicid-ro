import { XMLParser } from "fast-xml-parser";
import { parse } from "node-html-parser";
import { parseFeedDate } from "./feeds";
import { collapse, decodeEntities, htmlToText, truncate } from "./text";

/**
 * Pure parsers for the discovery methods other than RSS/Atom: XML sitemaps
 * (including Google News sitemaps), HTML listing pages (section archives,
 * search result pages) and GDELT DOC 2.0 search results. Each returns
 * "entries": a link with whatever title and date the source gives.
 * Nothing here fetches anything.
 */

export interface DiscoveredEntry {
  url: string;
  title: string;
  /** True when the title was derived from the URL (the page's headline replaces it later). */
  provisionalTitle: boolean;
  /** Publication time, when the source states it (ISO). */
  publishedAt: string | null;
  /** Last modification (sitemaps), used only to narrow historical searches. */
  lastModified: string | null;
  summary: string | null;
}

export class DiscoveryParseError extends Error {}

type Node = Record<string, unknown>;
const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

function textOf(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return String(v);
  if (v && typeof v === "object") {
    const t = (v as Node)["#text"];
    if (typeof t === "string" || typeof t === "number") return String(t).trim();
  }
  return "";
}

// ---------------------------------------------------------------------------
// Titles from URLs
// ---------------------------------------------------------------------------

/**
 * A readable title from a descriptive URL slug, e.g.
 * ".../femeie-ucisa-de-concubin-in-satul-x-123456.html" →
 * "femeie ucisa de concubin in satul x". Null when the URL has no slug of at
 * least three words (numeric or opaque URLs).
 */
export function slugTitle(url: string): string | null {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return null;
  }
  let best: string | null = null;
  for (const raw of path.split("/")) {
    let segment: string;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      segment = raw;
    }
    segment = segment
      .toLowerCase()
      .replace(/\.(s?html?|php|aspx?)$/, "")
      .replace(/[-_](?:id[-_]?)?\d{4,}$/, "")
      .replace(/^\d{4,}[-_]/, "");
    const words = segment.split(/[-_+]+/).filter((w) => /[a-zăâîșşțţ]/.test(w));
    if (words.length < 3) continue;
    const title = words.join(" ");
    if (!best || title.length > best.length) best = title;
  }
  return best ? truncate(best, 300) : null;
}

// ---------------------------------------------------------------------------
// Sitemaps (sitemaps.org protocol, Google News and image extensions)
// ---------------------------------------------------------------------------

export interface SitemapRef {
  url: string;
  lastModified: string | null;
}

export interface ParsedSitemap {
  kind: "index" | "urlset";
  sitemaps: SitemapRef[];
  entries: DiscoveredEntry[];
}

const MAX_SITEMAP_ENTRIES = 50_000;

export function parseSitemap(xml: string): ParsedSitemap {
  if (/<!ENTITY/i.test(xml)) throw new DiscoveryParseError("Fișierul sitemap conține declarații de entități, care nu sunt acceptate.");
  let doc: Node;
  try {
    doc = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: true, processEntities: true }).parse(xml) as Node;
  } catch {
    throw new DiscoveryParseError("Fișierul sitemap nu este un document XML valid.");
  }
  const index = doc.sitemapindex as Node | undefined;
  if (index) {
    const sitemaps = asArray(index.sitemap as Node | Node[] | undefined)
      .slice(0, MAX_SITEMAP_ENTRIES)
      .map((s) => ({ url: textOf(s.loc), lastModified: parseFeedDate(textOf(s.lastmod)) }))
      .filter((s) => /^https?:\/\//i.test(s.url));
    return { kind: "index", sitemaps, entries: [] };
  }
  const urlset = doc.urlset as Node | undefined;
  if (!urlset) throw new DiscoveryParseError("Documentul nu este un fișier sitemap.");
  const entries: DiscoveredEntry[] = [];
  for (const u of asArray(urlset.url as Node | Node[] | undefined).slice(0, MAX_SITEMAP_ENTRIES)) {
    const url = textOf(u.loc);
    if (!/^https?:\/\//i.test(url)) continue;
    const news = (Array.isArray(u.news) ? u.news[0] : u.news) as Node | undefined;
    const newsTitle = news ? collapse(decodeEntities(textOf(news.title))) : "";
    const derived = newsTitle ? null : slugTitle(url);
    entries.push({
      url,
      title: truncate(newsTitle || derived || "", 500),
      provisionalTitle: !newsTitle,
      publishedAt: news ? parseFeedDate(textOf(news.publication_date)) : null,
      lastModified: parseFeedDate(textOf(u.lastmod)),
      summary: null,
    });
  }
  return { kind: "urlset", sitemaps: [], entries };
}

/**
 * Year and month a child sitemap covers, when its URL says so
 * ("post-sitemap-2019-05.xml", "/sitemap/2019/05/", "sitemap-201905.xml",
 * "?yyyy=2019&mm=05").
 */
export function sitemapDateHint(url: string): { year: number; month: number | null } | null {
  const patterns = [
    /(?:^|[^\d])((?:19|20)\d{2})[-/_.]?(0[1-9]|1[0-2])(?:[-/_.]?(?:0[1-9]|[12]\d|3[01]))?(?:[^\d]|$)/,
    /[?&](?:yyyy|year|an)=((?:19|20)\d{2})(?:&(?:mm|month|luna)=(0?[1-9]|1[0-2]))?/i,
    /(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/,
  ];
  for (const pattern of patterns) {
    const m = pattern.exec(url);
    if (m) {
      const year = Number(m[1]);
      if (year < 1995 || year > 2100) continue;
      return { year, month: m[2] ? Number(m[2]) : null };
    }
  }
  return null;
}

/** Whether a child sitemap may contain entries from [from, to] (YYYY-MM-DD). */
export function sitemapMayCover(ref: SitemapRef, from: string, to: string): boolean {
  const hint = sitemapDateHint(ref.url);
  if (hint) {
    const start = hint.month ? `${hint.year}-${String(hint.month).padStart(2, "0")}-01` : `${hint.year}-01-01`;
    const end = hint.month ? `${hint.year}-${String(hint.month).padStart(2, "0")}-31` : `${hint.year}-12-31`;
    return end >= from && start <= to;
  }
  // A sitemap last modified before the period cannot contain articles from it.
  if (ref.lastModified && ref.lastModified.slice(0, 10) < from) return false;
  return true;
}

/** The child sitemaps most likely to hold the newest articles (for regular monitoring). */
export function newestSitemaps(refs: SitemapRef[], count: number): SitemapRef[] {
  const news = refs.filter((r) => /news|stiri|noutati/i.test(r.url));
  if (news.length) return news.slice(0, count);
  const key = (r: SitemapRef, i: number): string => {
    if (r.lastModified) return r.lastModified;
    const hint = sitemapDateHint(r.url);
    if (hint) return `${hint.year}-${String(hint.month ?? 12).padStart(2, "0")}`;
    return `0000-${String(i).padStart(6, "0")}`; // keep document order, newest last
  };
  return refs
    .map((r, i) => ({ r, k: key(r, i) }))
    .sort((a, b) => (a.k < b.k ? 1 : a.k > b.k ? -1 : 0))
    .slice(0, count)
    .map((x) => x.r);
}

// ---------------------------------------------------------------------------
// robots.txt sitemap declarations
// ---------------------------------------------------------------------------

export function robotsSitemaps(robotsTxt: string): string[] {
  const urls = new Set<string>();
  for (const line of robotsTxt.split(/\r?\n/).slice(0, 20000)) {
    const m = /^\s*sitemap\s*:\s*(\S+)/i.exec(line);
    if (m && /^https?:\/\//i.test(m[1])) urls.add(m[1]);
  }
  return [...urls].slice(0, 50);
}

// ---------------------------------------------------------------------------
// HTML listing pages
// ---------------------------------------------------------------------------

const NON_ARTICLE = /\/(?:tag|tags|eticheta|etichete|autor|author|categorie|category|cauta|cautare|search|page|pagina|login|cont|abonare|newsletter|contact|despre|termeni|politica|cookies?|gdpr|rss|feed)(?:\/|$)/i;

function sameSite(a: URL, b: URL): boolean {
  const strip = (h: string) => h.toLowerCase().replace(/^www\./, "");
  return strip(a.host) === strip(b.host);
}

/**
 * Article links on a listing page: same site, not navigation (tags, authors,
 * pagination…), and either matching `pattern` or having a descriptive slug.
 * The link text is used as the title when it is long enough.
 */
export function extractListingLinks(html: string, pageUrl: string, pattern: RegExp | null = null, max = 300): DiscoveredEntry[] {
  const base = new URL(pageUrl);
  const root = parse(html);
  const found = new Map<string, DiscoveredEntry>();
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href")?.trim();
    if (!href || href.startsWith("#") || /^(?:javascript|mailto|tel):/i.test(href)) continue;
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !sameSite(url, base)) continue;
    url.hash = "";
    const key = url.toString();
    if (key === base.toString() || url.pathname === "/") continue;
    if (pattern ? !pattern.test(key) : NON_ARTICLE.test(url.pathname)) continue;
    const anchor = truncate(collapse(htmlToText(a.innerHTML)), 500);
    const slug = slugTitle(key);
    if (!pattern && !slug) continue;
    const useAnchor = anchor.length >= 20;
    const title = useAnchor ? anchor : (slug ?? anchor);
    if (!title) continue;
    const previous = found.get(key);
    if (previous && (previous.provisionalTitle === false || previous.title.length >= title.length)) continue;
    found.set(key, { url: key, title, provisionalTitle: !useAnchor, publishedAt: null, lastModified: null, summary: null });
    if (found.size >= max) break;
  }
  return [...found.values()];
}

/** The URL of page `n` of a listing source ("{page}" placeholder; page 1 may omit it). */
export function listingPageUrl(template: string, page: number): string {
  return template.includes("{page}") ? template.replaceAll("{page}", String(page)) : template;
}

// ---------------------------------------------------------------------------
// GDELT DOC 2.0 API (free, no key; covers roughly the last three months)
// ---------------------------------------------------------------------------

export const GDELT_ENDPOINT = "https://api.gdeltproject.org/api/v2/doc/doc";
export const GDELT_DEFAULT_QUERY = "sourcecountry:romania theme:KILL";
/** The DOC API only searches a rolling window of about three months. */
export const GDELT_WINDOW_DAYS = 85;

function gdeltTime(date: Date): string {
  return date.toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

/** The stored source URL for a GDELT query (time window added when fetching). */
export function gdeltSourceUrl(query: string): string {
  const u = new URL(GDELT_ENDPOINT);
  u.searchParams.set("query", query);
  u.searchParams.set("mode", "ArtList");
  u.searchParams.set("format", "json");
  u.searchParams.set("maxrecords", "250");
  u.searchParams.set("sort", "DateDesc");
  return u.toString();
}

export function gdeltRequestUrl(sourceUrl: string, start: Date, end: Date): string {
  const u = new URL(sourceUrl);
  u.searchParams.set("startdatetime", gdeltTime(start));
  u.searchParams.set("enddatetime", gdeltTime(end));
  return u.toString();
}

/** "20261220T143000Z" → ISO */
function gdeltDate(value: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})T?(\d{2})(\d{2})(\d{2})Z?$/.exec(value.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z` : null;
}

export function parseGdelt(body: string): DiscoveredEntry[] {
  const text = body.trim();
  if (!text) return [];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // The API answers errors (e.g. an invalid query) as plain text.
    throw new DiscoveryParseError(`GDELT: ${truncate(collapse(text), 200)}`);
  }
  const articles = (data as { articles?: unknown }).articles;
  if (!Array.isArray(articles)) return [];
  const entries: DiscoveredEntry[] = [];
  for (const a of articles.slice(0, 250)) {
    const item = a as { url?: unknown; title?: unknown; seendate?: unknown };
    const url = typeof item.url === "string" ? item.url.trim() : "";
    if (!/^https?:\/\//i.test(url)) continue;
    const title = typeof item.title === "string" ? truncate(collapse(decodeEntities(item.title)), 500) : "";
    const derived = title || slugTitle(url) || "";
    if (!derived) continue;
    entries.push({
      url,
      title: derived,
      provisionalTitle: !title,
      // "seendate" is when GDELT saw the article, not its publication date:
      // the page's own metadata provides that later.
      publishedAt: null,
      lastModified: typeof item.seendate === "string" ? gdeltDate(item.seendate) : null,
      summary: null,
    });
  }
  return entries;
}
