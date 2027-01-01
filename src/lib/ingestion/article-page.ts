import "server-only";
import { decodeText, FetchError, safeFetch, userAgent } from "./fetcher";
import type { HostPolicy } from "./host-policy";
import { extractArticlePage, type ArticlePage } from "./html";
import { isAllowedByRobots } from "./robots";
import { collapse } from "./text";
import { TimeLimitError, withTimeLimit } from "./time-limit";

/**
 * Reads one article page politely: robots.txt, the per-host pause, size and
 * time limits. Paywalls and access restrictions are never bypassed, and the
 * text only ever lives in memory.
 */

/** A failure worth another attempt later (its message is shown to editors). */
export class TransientError extends Error {}

export type PageResult =
  | { status: "deferred"; seconds: number }
  /** `finalUrl`: where the page was read, after any redirects. */
  | { status: string; page: ArticlePage | null; finalUrl?: string };

/** An ordinary article page is read in well under a second. */
const READING_MS = 5_000;

export async function fetchArticlePage(rawUrl: string, policy: HostPolicy, onRequest: () => void = () => {}): Promise<PageResult> {
  const url = new URL(rawUrl);
  const rules = await policy.robotsFor(url);
  if (!isAllowedByRobots(rules, url.pathname + url.search)) return { status: "robots_disallowed", page: null };
  const defer = await policy.waitTurn(url, rules);
  if (defer) return { status: "deferred", seconds: defer };
  onRequest();
  let result;
  try {
    result = await safeFetch(rawUrl, {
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
  if (finalUrl.host !== url.host && !(await policy.isAllowed(finalUrl))) return { status: "robots_disallowed", page: null };
  let page: ArticlePage;
  try {
    page = withTimeLimit(READING_MS, () => extractArticlePage(decodeText(result), result.url));
  } catch (error) {
    // Like a page that is too large: the article is judged by its headline and summary.
    if (error instanceof TimeLimitError) return { status: "unavailable", page: null };
    throw error;
  }
  // Paywalled content: only the publicly declared metadata is used.
  if (page.accessibleForFree === false) return { status: "metadata_only", page: { ...page, text: "" }, finalUrl: result.url };
  return { status: "fetched", page, finalUrl: result.url };
}

/**
 * Reads articles again for a comparison. Each article is read at most once,
 * one at a time per site, the main article of a case before its other ones;
 * an article that cannot be read in time is simply missing (null), and the
 * comparison uses the stored facts instead.
 */
export class ArticleReader {
  private readonly texts = new Map<string, string>();
  private readonly failed = new Set<string>();
  private readonly queues = new Map<string, { main: (() => Promise<void>)[]; extra: (() => Promise<void>)[] }>();
  pagesRead = 0;

  constructor(private readonly policy: HostPolicy) {}

  async read(url: string, until: number, extra = false): Promise<string | null> {
    let host: string;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
      host = parsed.host;
    } catch {
      return null; // The fictional demo articles have local addresses.
    }
    const known = this.texts.get(url);
    if (known) return known;
    if (this.failed.has(url)) return null;
    return new Promise((resolve) => {
      // Nobody waits longer than asked; a page that arrives later still serves the next comparison.
      const timer = setTimeout(() => resolve(null), Math.max(0, until - Date.now()));
      const job = async () => {
        const text = await this.readNow(url, until);
        clearTimeout(timer);
        resolve(text);
      };
      const running = this.queues.get(host);
      if (running) {
        running[extra ? "extra" : "main"].push(job);
        return;
      }
      const queue = { main: [] as (() => Promise<void>)[], extra: [] as (() => Promise<void>)[] };
      this.queues.set(host, queue);
      void (async () => {
        for (let next: (() => Promise<void>) | undefined = job; next; next = queue.main.shift() ?? queue.extra.shift()) await next();
        this.queues.delete(host);
      })();
    });
  }

  private async readNow(url: string, until: number): Promise<string | null> {
    const known = this.texts.get(url);
    if (known) return known;
    if (this.failed.has(url) || Date.now() > until) return null;
    try {
      const result = await fetchArticlePage(url, this.policy, () => this.pagesRead++);
      const text = "page" in result && result.page ? collapse(result.page.text) : "";
      if (text) {
        this.texts.set(url, text);
        return text;
      }
    } catch (error) {
      if (!(error instanceof FetchError) && !(error instanceof TransientError)) console.error(error);
    }
    this.failed.add(url);
    return null;
  }
}
