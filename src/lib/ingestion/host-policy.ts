import "server-only";
import type { Queryable } from "@/lib/db/pool";
import { decodeText, FetchError, ROBOTS_TOKEN, safeFetch, userAgent } from "./fetcher";
import { ALLOW_ALL, DISALLOW_ALL, isAllowedByRobots, parseRobots, type RobotsRules } from "./robots";

/**
 * Per-host rules: robots.txt (cached for 24 hours in femicid.fetch_hosts)
 * and politeness (a minimum interval between requests to the same host,
 * or the site's Crawl-delay if it is longer).
 *
 * RFC 9309: a missing robots.txt (4xx) allows everything; an unreachable one
 * (5xx, network error) is treated as "disallow everything" until it can be read.
 */

const ROBOTS_TTL_MS = 24 * 3600 * 1000;
const MAX_INLINE_WAIT_MS = 15_000;

interface HostRow {
  robots_txt: string | null;
  robots_status: "ok" | "missing" | "unreachable" | null;
  robots_fetched_at: Date | null;
  last_request_at: Date | null;
}

function rulesOf(row: Pick<HostRow, "robots_txt" | "robots_status">): RobotsRules {
  if (row.robots_status === "ok") return parseRobots(row.robots_txt ?? "", ROBOTS_TOKEN);
  if (row.robots_status === "missing") return ALLOW_ALL;
  return DISALLOW_ALL;
}

export class HostPolicy {
  private readonly rules = new Map<string, RobotsRules>();

  constructor(
    private readonly db: Queryable,
    private readonly minIntervalSeconds: number,
  ) {}

  /** robots.txt rules for the URL's origin (fetched at most once a day). */
  async robotsFor(url: URL): Promise<RobotsRules> {
    const host = url.host.toLowerCase();
    const cached = this.rules.get(host);
    if (cached) return cached;

    const { rows } = await this.db.query<HostRow>(
      "select robots_txt, robots_status, robots_fetched_at, last_request_at from femicid.fetch_hosts where host = $1",
      [host],
    );
    const row = rows[0];
    if (row?.robots_fetched_at && Date.now() - row.robots_fetched_at.getTime() < ROBOTS_TTL_MS) {
      const rules = rulesOf(row);
      this.rules.set(host, rules);
      return rules;
    }

    let status: HostRow["robots_status"] = "unreachable";
    let text: string | null = null;
    try {
      await this.waitTurn(url, null);
      const result = await safeFetch(new URL("/robots.txt", url).toString(), {
        accept: "text/plain",
        maxBytes: 500_000,
        timeoutMs: 10_000,
        headers: { "user-agent": userAgent() },
      });
      if (result.status >= 200 && result.status < 300) {
        status = "ok";
        text = decodeText(result).slice(0, 500_000);
      } else if (result.status >= 400 && result.status < 500) {
        status = "missing";
      }
    } catch (error) {
      if (!(error instanceof FetchError)) throw error;
    }
    await this.db.query(
      `insert into femicid.fetch_hosts (host, robots_txt, robots_status, robots_fetched_at)
       values ($1, $2, $3, now())
       on conflict (host) do update set robots_txt = excluded.robots_txt, robots_status = excluded.robots_status,
         robots_fetched_at = excluded.robots_fetched_at`,
      [host, text, status],
    );
    const rules = rulesOf({ robots_txt: text, robots_status: status });
    this.rules.set(host, rules);
    return rules;
  }

  async isAllowed(url: URL): Promise<boolean> {
    return isAllowedByRobots(await this.robotsFor(url), url.pathname + url.search);
  }

  /**
   * Waits until a request to the host is allowed and records it. Returns
   * the number of seconds to defer instead when the wait would be long.
   */
  async waitTurn(url: URL, rules: RobotsRules | null): Promise<number> {
    const host = url.host.toLowerCase();
    const intervalMs = Math.max(this.minIntervalSeconds, rules?.crawlDelaySeconds ?? 0) * 1000;
    const { rows } = await this.db.query<{ last_request_at: Date | null }>(
      "select last_request_at from femicid.fetch_hosts where host = $1",
      [host],
    );
    const last = rows[0]?.last_request_at?.getTime() ?? 0;
    const wait = last + intervalMs - Date.now();
    if (wait > MAX_INLINE_WAIT_MS) return Math.ceil(wait / 1000);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    await this.db.query(
      `insert into femicid.fetch_hosts (host, last_request_at) values ($1, now())
       on conflict (host) do update set last_request_at = excluded.last_request_at`,
      [host],
    );
    return 0;
  }
}
