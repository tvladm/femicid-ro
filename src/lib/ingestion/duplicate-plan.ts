import { daysApart, jaccard, POSSIBLE_THRESHOLD, scorePair, titleTokens } from "./dedup";

/**
 * Pure rules of the AI duplicate check among published cases (owner's
 * choice, 25 December 2026): one comparison per county over the whole period,
 * one for the cases without a county, compared with the cases of the same
 * years, and one over all cases at once, whatever their county (owner's
 * request, 29 December 2026). A comparison is skipped when none of its cases
 * changed since its last check.
 * The model sees short labels (R1, R2…), never database ids.
 *
 * In each comparison the AI lists the sets of cases that could be one killing;
 * the pairs that resemble each other by simple rules are added to them, so
 * that a pair the model overlooked in a long list is still decided. Each
 * resulting cluster is then decided by the AI (see case-duplicates.ts).
 */

export interface PublishedCaseFacts {
  id: string;
  title: string;
  countyCode: string | null;
  incidentDate: string | null;
  locality: string | null;
  ages: (number | null)[];
  relationship: string | null;
  reportedOn: string | null;
  updatedAt: Date;
}

export interface DuplicateCheckTask {
  /** County code, "unknown" for the cases without a county, or "all" for every case. */
  key: string;
  cases: PublishedCaseFacts[];
  /** Ids of the cases every group must include (the cases without a county). */
  focus: string[] | null;
  /** Pairs that resemble each other by the rules, always decided by the AI. */
  pairs: [string, string][];
  /** When this comparison was last made (null: never under the current methodology). */
  since: Date | null;
}

/**
 * Version of the duplicate rules, for skipping what did not change since the
 * last check. Raised together with METHODOLOGY_VERSION, but only when this
 * check changes, so other changes do not make it repeat (and cost) everything.
 */
export const DUPLICATE_RULES_VERSION = "2026-12-v12";

export const UNKNOWN_COUNTY_KEY = "unknown";
export const ALL_CASES_KEY = "all";

/** Most cases in one request of the first step; a longer list is sent in overlapping parts, in the order of time. */
export const PART_SIZE = 120;
const PART_OVERLAP = 40;

const CLOSE_DAYS = 3;
const REPORTED_CLOSE_DAYS = 10;

function shareAge(a: PublishedCaseFacts, b: PublishedCaseFacts): boolean | null {
  const known = (c: PublishedCaseFacts) => c.ages.filter((x): x is number => x !== null);
  const [x, y] = [known(a), known(b)];
  if (!x.length || !y.length) return null;
  return x.some((i) => y.some((j) => Math.abs(i - j) <= 2));
}

/** Two cases of one county worth a decision: similar facts, or killed or reported at almost the same time. */
export function resembleInCounty(a: PublishedCaseFacts, b: PublishedCaseFacts): boolean {
  if (scorePair(a, b).score >= POSSIBLE_THRESHOLD) return true;
  const incident = daysApart(a.incidentDate, b.incidentDate);
  if (incident !== null) return incident <= CLOSE_DAYS;
  const reported = daysApart(a.reportedOn, b.reportedOn);
  return reported !== null && reported <= REPORTED_CLOSE_DAYS && shareAge(a, b) !== false;
}

const tokenCache = new WeakMap<PublishedCaseFacts, Set<string>>();
function tokensOf(c: PublishedCaseFacts): Set<string> {
  const known = tokenCache.get(c);
  if (known) return known;
  const tokens = titleTokens(c.title);
  tokenCache.set(c, tokens);
  return tokens;
}

/**
 * Two cases of different counties worth a decision: one article may name the
 * county of the hospital, the court or the victim's home. They need the same
 * age and time, or nearly the same headline.
 */
export function resembleAcrossCounties(a: PublishedCaseFacts, b: PublishedCaseFacts): boolean {
  if (jaccard(tokensOf(a), tokensOf(b)) >= 0.5) return true;
  if (shareAge(a, b) !== true) return false;
  const days = daysApart(a.incidentDate, b.incidentDate) ?? daysApart(a.reportedOn, b.reportedOn);
  return days !== null && days <= CLOSE_DAYS;
}

function pairsOf(cases: PublishedCaseFacts[], alike: (a: PublishedCaseFacts, b: PublishedCaseFacts) => boolean): [string, string][] {
  return cases.flatMap((a, i) => cases.slice(i + 1).flatMap((b): [string, string][] => (alike(a, b) ? [[a.id, b.id]] : [])));
}

/** Joins overlapping groups; every cluster has two or more cases, in the order of `order`. */
export function clustersOf(groups: string[][], order: string[]): string[][] {
  const root = new Map<string, string>();
  const find = (id: string): string => {
    const parent = root.get(id) ?? id;
    return parent === id ? id : find(parent);
  };
  for (const g of groups) for (const id of g.slice(1)) if (find(id) !== find(g[0])) root.set(find(id), find(g[0]));
  const members = new Set(groups.filter((g) => g.length > 1).flat());
  return [...Map.groupBy(order.filter((id) => members.has(id)), find).values()].filter((c) => c.length > 1);
}

function yearOf(c: PublishedCaseFacts): string | null {
  return (c.incidentDate ?? c.reportedOn)?.slice(0, 4) ?? null;
}

/**
 * The comparisons to make: one per county with two or more cases, one for the
 * cases without a county, and one over all cases when they are not all in one
 * county. The last one finds the killings filed under different counties.
 */
export function planDuplicateChecks(cases: PublishedCaseFacts[], lastChecked: Map<string, Date>): { tasks: DuplicateCheckTask[]; unchanged: number } {
  const byCounty = new Map<string, PublishedCaseFacts[]>();
  const unknown: PublishedCaseFacts[] = [];
  for (const c of cases) {
    if (!c.countyCode) unknown.push(c);
    else byCounty.set(c.countyCode, [...(byCounty.get(c.countyCode) ?? []), c]);
  }
  const all: Omit<DuplicateCheckTask, "since">[] = [];
  for (const [key, list] of [...byCounty].sort(([a], [b]) => a.localeCompare(b))) {
    if (list.length >= 2) all.push({ key, cases: list, focus: null, pairs: pairsOf(list, resembleInCounty) });
  }
  if (unknown.length) {
    const years = new Set(unknown.map(yearOf));
    const others = cases.filter((c) => c.countyCode && years.has(yearOf(c)));
    const list = [...unknown, ...others];
    if (list.length >= 2) all.push({ key: UNKNOWN_COUNTY_KEY, cases: list, focus: unknown.map((c) => c.id), pairs: [] });
  }
  if (cases.length >= 2 && (byCounty.size > 1 || unknown.length)) {
    const across = pairsOf(cases, (a, b) => Boolean(a.countyCode && b.countyCode) && a.countyCode !== b.countyCode && resembleAcrossCounties(a, b));
    all.push({ key: ALL_CASES_KEY, cases, focus: null, pairs: across });
  }
  const tasks = all
    .map((t) => ({ ...t, since: lastChecked.get(t.key) ?? null }))
    .filter((t) => !t.since || t.cases.some((c) => c.updatedAt > t.since!));
  return { tasks, unchanged: all.length - tasks.length };
}

/** A long list in parts that overlap, so cases close in time are always together in one of them. */
export function partsOf<T>(list: T[], size = PART_SIZE, overlap = PART_OVERLAP): T[][] {
  if (list.length <= size) return [list];
  const parts: T[][] = [];
  for (let start = 0; ; start += size - overlap) {
    parts.push(list.slice(start, start + size));
    if (start + size >= list.length) return parts;
  }
}

/** Short labels for the model, and the way back to case ids. */
export function labelCases(cases: PublishedCaseFacts[]): { labelOf: Map<string, string>; idOf: Map<string, string> } {
  const labelOf = new Map<string, string>();
  const idOf = new Map<string, string>();
  cases.forEach((c, i) => {
    labelOf.set(c.id, `R${i + 1}`);
    idOf.set(`R${i + 1}`, c.id);
  });
  return { labelOf, idOf };
}

export interface ProposedGroup {
  ids: string[];
  reason: string;
  /** Label of the article the archive should show, and why (second step only). */
  keep?: string;
  keep_reason?: string;
}

export interface CaseGroup {
  caseIds: string[];
  reason: string;
  keep: string | null;
  keepReason: string;
}

/**
 * Keeps only well-formed groups: known labels, each case in one group at
 * most, two or more cases, and at least one focus case when there is a focus.
 */
export function validGroups(groups: ProposedGroup[], idOf: Map<string, string>, focus: string[] | null): CaseGroup[] {
  const used = new Set<string>();
  const out: CaseGroup[] = [];
  for (const g of groups) {
    const caseIds = [...new Set(g.ids.map((label) => idOf.get(label.trim().toUpperCase())).filter((id): id is string => Boolean(id)))].filter(
      (id) => !used.has(id),
    );
    if (caseIds.length < 2) continue;
    if (focus && !caseIds.some((id) => focus.includes(id))) continue;
    caseIds.forEach((id) => used.add(id));
    out.push({ caseIds, reason: g.reason.trim().slice(0, 300), keep: g.keep?.trim().toUpperCase() || null, keepReason: (g.keep_reason ?? "").trim().slice(0, 300) });
  }
  return out;
}

/** Case columns a merged duplicate may fill in when the kept case does not know them. */
export interface FillableFacts {
  county_code: string | null;
  locality: string | null;
  area_type: string | null;
  incident_date: string | null;
  incident_date_precision: string | null;
  perpetrator_relationship: string | null;
  previous_violence_reported: boolean | null;
  protection_order_issued: boolean | null;
  previous_threats_documented: boolean | null;
}

const AGREED: (keyof FillableFacts)[] = [
  "perpetrator_relationship",
  "previous_violence_reported",
  "protection_order_issued",
  "previous_threats_documented",
];

function agreed<T>(values: (T | null)[]): T | null {
  const known = values.filter((v): v is T => v !== null);
  return known.length && known.every((v) => v === known[0]) ? known[0] : null;
}

/**
 * Facts the kept case lacks and every merged case that states them agrees
 * on. A locality or area type is taken only from cases in the same county.
 * Unknown stays unknown when they disagree.
 */
export function missingFacts(keeper: FillableFacts, others: FillableFacts[]): Partial<FillableFacts> {
  const out: Partial<FillableFacts> = {};
  const county = keeper.county_code ?? agreed(others.map((o) => o.county_code));
  if (!keeper.county_code && county) out.county_code = county;
  const sameCounty = others.filter((o) => county && o.county_code === county);
  for (const field of ["locality", "area_type"] as const) {
    if (keeper[field] === null) {
      const v = agreed(sameCounty.map((o) => o[field]));
      if (v !== null) out[field] = v;
    }
  }
  if (keeper.incident_date === null) {
    const v = agreed(others.map((o) => (o.incident_date ? `${o.incident_date}|${o.incident_date_precision}` : null)));
    if (v) {
      const [date, precision] = v.split("|");
      out.incident_date = date;
      out.incident_date_precision = precision;
    }
  }
  for (const field of AGREED) {
    if (keeper[field] === null) {
      const v = agreed(others.map((o) => o[field] as string | boolean | null));
      if (v !== null) (out as Record<string, unknown>)[field] = v;
    }
  }
  return out;
}
