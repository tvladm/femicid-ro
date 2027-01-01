/**
 * robots.txt (RFC 9309): groups matched by product token, longest-match
 * Allow/Disallow with `*` and `$`, plus the non-standard Crawl-delay.
 */

export interface RobotsRules {
  rules: { allow: boolean; pattern: string }[];
  crawlDelaySeconds: number | null;
}

interface Group {
  agents: string[];
  rules: { allow: boolean; pattern: string }[];
  crawlDelay: number | null;
}

export function parseRobots(text: string, token: string): RobotsRules {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r?\n/).slice(0, 20000)) {
    const line = rawLine.split("#", 1)[0].trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      // An empty Disallow allows everything; it adds no rule.
      if (value) current.rules.push({ allow: key === "allow", pattern: value });
    } else if (key === "crawl-delay") {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) current.crawlDelay = Math.min(n, 3600);
    }
  }

  const lower = token.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && lower.startsWith(a)));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes("*"));
  return {
    rules: chosen.flatMap((g) => g.rules),
    crawlDelaySeconds: chosen.reduce<number | null>((max, g) => (g.crawlDelay === null ? max : Math.max(max ?? 0, g.crawlDelay)), null),
  };
}

/**
 * `*` stands for any text and a final `$` for the end of the address. Written
 * without a regular expression: a rule with many `*` can make one take minutes.
 */
function matchesPattern(pattern: string, target: string): boolean {
  const anchored = pattern.endsWith("$");
  const [start, ...rest] = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  if (!target.startsWith(start)) return false;
  let at = start.length;
  for (const [i, part] of rest.entries()) {
    if (anchored && i === rest.length - 1) return target.length - part.length >= at && target.endsWith(part);
    const found = target.indexOf(part, at);
    if (found === -1) return false;
    at = found + part.length;
  }
  return !anchored || at === target.length;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Whether `pathWithQuery` (e.g. "/stiri/a?x=1") may be fetched. */
export function isAllowedByRobots(robots: RobotsRules, pathWithQuery: string): boolean {
  const target = safeDecode(pathWithQuery);
  let best: { allow: boolean; length: number } | null = null;
  for (const rule of robots.rules) {
    if (!matchesPattern(safeDecode(rule.pattern), target)) continue;
    const length = rule.pattern.length;
    // Longest match wins; on a tie, Allow wins (least restrictive).
    if (!best || length > best.length || (length === best.length && rule.allow)) best = { allow: rule.allow, length };
  }
  return best ? best.allow : true;
}

/** RFC 9309 §2.3.1: unreachable (5xx/network) means "disallow all"; 4xx means "allow all". */
export const DISALLOW_ALL: RobotsRules = { rules: [{ allow: false, pattern: "/" }], crawlDelaySeconds: null };
export const ALLOW_ALL: RobotsRules = { rules: [], crawlDelaySeconds: null };
