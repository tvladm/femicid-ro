import {
  AGE_GROUPS,
  AREAS,
  RELATIONSHIPS,
  isIntimatePartner,
  relationshipKeyOf,
  type AgeGroupKey,
  type AreaKey,
  type RelationshipKey,
} from "@/lib/classification/categories";
import type { PublicCase } from "@/lib/data/public-case";
import { COUNTY_CODES, getCounty, type CountyCode } from "@/lib/geography/counties";
import { filterByPeriod, sortByRecency } from "./aggregate";
import type { Period, YearRange } from "./periods";

/**
 * Statistics for /statistici. Pure functions over the public case list.
 *
 * Conventions (SPEC §17):
 * - Incidents and victims are counted separately; one incident = one case.
 * - Unknown values are a category of their own and are never counted as "no".
 * - Shares are computed over cases where the information is known, and every
 *   share is reported together with its denominator.
 * - Periods are assigned by the case's reference date (incident date, or the
 *   primary publication date when the incident date is unknown).
 */

export interface StatsScope {
  period: Period;
  county: CountyCode | null;
}

export function filterScope(cases: readonly PublicCase[], scope: StatsScope): PublicCase[] {
  const inPeriod = filterByPeriod(cases, scope.period);
  return scope.county ? inPeriod.filter((c) => c.countyCode === scope.county) : inPeriod;
}

// ---------------------------------------------------------------------------
// Calendar helpers (string-based, no time zones involved)
// ---------------------------------------------------------------------------

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** "2026-12-15" → "2026-12". */
function monthOf(date: string): string {
  return date.slice(0, 7);
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Months from `start` to `end` inclusive ("YYYY-MM"), in order. */
export function monthsBetween(start: string, end: string): string[] {
  const out: string[] = [];
  let [y, m] = [Number(start.slice(0, 4)), Number(start.slice(5, 7))];
  const [ey, em] = [Number(end.slice(0, 4)), Number(end.slice(5, 7))];
  while (y < ey || (y === ey && m <= em)) {
    out.push(monthKey(y, m));
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export interface Overview {
  incidents: number;
  /** Sum of victims over incidents whose number of victims is known. */
  victims: number;
  /** Incidents whose number of victims is not reported. */
  incidentsWithUnknownVictimCount: number;
  /** Calendar months in the period up to the data cut-off (the current month counts). */
  months: number;
  /** Incidents per month, `null` when no month is covered. */
  averagePerMonth: number | null;
  /** Counties (of 42) with at least one documented incident. */
  countiesWithCases: number;
  /** Incidents without an identified county. */
  unassigned: number;
}

/**
 * Months covered by the period: from its first month (or the monitoring
 * start) to its last month, never beyond the data cut-off.
 */
export function coveredMonths(period: Period, coverageStart: string, cutoff: string): string[] {
  const first = monthOf(coverageStart);
  const last = monthOf(cutoff);
  if (period.kind === "all") return first <= last ? monthsBetween(first, last) : [];
  const start = monthKey(period.year, 1) < first ? first : monthKey(period.year, 1);
  const end = monthKey(period.year, 12) > last ? last : monthKey(period.year, 12);
  return start <= end ? monthsBetween(start, end) : [];
}

export function overview(scoped: readonly PublicCase[], months: number): Overview {
  let victims = 0;
  let unknownVictims = 0;
  const counties = new Set<CountyCode>();
  let unassigned = 0;
  for (const c of scoped) {
    if (c.victimCount === null) unknownVictims += 1;
    else victims += c.victimCount;
    if (c.countyCode) counties.add(c.countyCode);
    else unassigned += 1;
  }
  return {
    incidents: scoped.length,
    victims,
    incidentsWithUnknownVictimCount: unknownVictims,
    months,
    averagePerMonth: months > 0 ? scoped.length / months : null,
    countiesWithCases: counties.size,
    unassigned,
  };
}

// ---------------------------------------------------------------------------
// Comparison with the equivalent previous period
// ---------------------------------------------------------------------------

export interface PeriodComparison {
  year: number;
  previousYear: number;
  current: number;
  previous: number;
  /** Last day compared, as "MM-DD" (e.g. "12-14"); "12-31" for full years. */
  throughMonthDay: string;
  /** Whether the compared span is a full calendar year. */
  fullYear: boolean;
}

/** Whether a case's reference date falls on or before `MM-DD` of its year. */
function onOrBefore(c: PublicCase, monthDay: string): boolean {
  const ref = c.referenceDate;
  const md = ref.slice(5);
  if (md.length === 5) return md <= monthDay;
  // Month-only date: counted when the month has started by the cut-off.
  if (md.length === 2) return md <= monthDay.slice(0, 2);
  return monthDay === "12-31";
}

/**
 * Compares a year with the same calendar span of the previous year (for the
 * current, partial year: 1 January up to the data cut-off in both years).
 * Returns `null` for multi-year periods or when the previous year is outside
 * the monitored range, where a comparison would be misleading.
 */
export function compareWithPreviousYear(
  cases: readonly PublicCase[],
  scope: StatsScope,
  range: YearRange | null,
  cutoff: string,
): PeriodComparison | null {
  if (scope.period.kind !== "year" || !range) return null;
  const year = scope.period.year;
  const previousYear = year - 1;
  if (previousYear < range.first) return null;
  const cutoffYear = Number(cutoff.slice(0, 4));
  if (year > cutoffYear) return null;
  const partial = year === cutoffYear && cutoff.slice(5) < "12-31";
  let throughMonthDay = partial ? cutoff.slice(5) : "12-31";
  // 29 February has no equivalent in a non-leap previous year.
  if (throughMonthDay === "02-29") throughMonthDay = "02-28";

  const count = (y: number) =>
    filterScope(cases, { ...scope, period: { kind: "year", year: y } }).filter((c) => onOrBefore(c, throughMonthDay)).length;
  return {
    year,
    previousYear,
    current: count(year),
    previous: count(previousYear),
    throughMonthDay,
    fullYear: !partial,
  };
}

// ---------------------------------------------------------------------------
// Evolution over time
// ---------------------------------------------------------------------------

export interface MonthPoint {
  /** "YYYY-MM" */
  key: string;
  year: number;
  month: number;
  count: number;
  /** False for months after the data cut-off (no data yet, not zero). */
  available: boolean;
  /** True for the month containing the cut-off when it is not complete. */
  partial: boolean;
}

/**
 * Incidents per month. Months after the cut-off are marked unavailable
 * rather than shown as zero. Cases whose reference date has no month are
 * reported separately by `casesWithoutMonth`.
 */
export function monthlySeries(scoped: readonly PublicCase[], months: readonly string[], cutoff: string, allMonths: readonly string[] = months): MonthPoint[] {
  const counts = new Map<string, number>();
  for (const c of scoped) {
    if (c.referenceDate.length < 7) continue;
    const k = monthOf(c.referenceDate);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const cutoffMonth = monthOf(cutoff);
  const [cy, cm] = [Number(cutoff.slice(0, 4)), Number(cutoff.slice(5, 7))];
  const cutoffComplete = Number(cutoff.slice(8, 10)) === lastDayOfMonth(cy, cm);
  const covered = new Set(months);
  return allMonths.map((key) => {
    const year = Number(key.slice(0, 4));
    const month = Number(key.slice(5, 7));
    const available = covered.has(key);
    return {
      key,
      year,
      month,
      count: available ? (counts.get(key) ?? 0) : 0,
      available,
      partial: key === cutoffMonth && !cutoffComplete,
    };
  });
}

export function casesWithoutMonth(scoped: readonly PublicCase[]): number {
  return scoped.filter((c) => c.referenceDate.length < 7).length;
}

export interface YearPoint {
  year: number;
  count: number;
  /** The year is not complete in the data (current year). */
  partial: boolean;
}

export function yearlySeries(cases: readonly PublicCase[], county: CountyCode | null, range: YearRange | null, cutoff: string): YearPoint[] {
  if (!range) return [];
  const cutoffYear = Number(cutoff.slice(0, 4));
  const out: YearPoint[] = [];
  for (let year = range.first; year <= Math.min(range.last, cutoffYear); year++) {
    out.push({
      year,
      count: filterScope(cases, { period: { kind: "year", year }, county }).length,
      partial: year === cutoffYear && cutoff.slice(5) < "12-31",
    });
  }
  return out;
}

export interface CumulativeSeries {
  year: number;
  /** Running total at the end of each month (index 0 = January); `null` after the cut-off. */
  values: (number | null)[];
}

/** Running yearly totals by month, for comparing the pace of each year. */
export function cumulativeByMonth(cases: readonly PublicCase[], county: CountyCode | null, years: readonly number[], cutoff: string): CumulativeSeries[] {
  const cutoffMonth = monthOf(cutoff);
  return years.map((year) => {
    const scoped = filterScope(cases, { period: { kind: "year", year }, county });
    const perMonth = Array.from({ length: 12 }, () => 0);
    let undated = 0;
    for (const c of scoped) {
      if (c.referenceDate.length >= 7) perMonth[Number(c.referenceDate.slice(5, 7)) - 1] += 1;
      else undated += 1;
    }
    let running = 0;
    const values = perMonth.map((n, i) => {
      if (monthKey(year, i + 1) > cutoffMonth) return null;
      running += n;
      return running;
    });
    // Cases dated only to the year are added at the end of the year (or at the
    // cut-off for the current year) so the final total matches the yearly count.
    if (undated > 0) {
      const lastIndex = values.reduce<number>((acc, v, i) => (v !== null ? i : acc), -1);
      if (lastIndex >= 0) values[lastIndex] = (values[lastIndex] ?? 0) + undated;
    }
    return { year, values };
  });
}

// ---------------------------------------------------------------------------
// Geography
// ---------------------------------------------------------------------------

export interface CountyCount {
  code: CountyCode;
  count: number;
}

/** All 42 counties, most incidents first, ties in alphabetical order. */
export function countyRanking(scoped: readonly PublicCase[]): CountyCount[] {
  const counts = new Map<CountyCode, number>(COUNTY_CODES.map((c) => [c, 0]));
  for (const c of scoped) if (c.countyCode) counts.set(c.countyCode, counts.get(c.countyCode)! + 1);
  return [...counts.entries()]
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count || getCounty(a.code).name.localeCompare(getCounty(b.code).name, "ro"));
}

// ---------------------------------------------------------------------------
// Categorical distributions
// ---------------------------------------------------------------------------

export interface CategoryCount<K extends string> {
  key: K;
  label: string;
  count: number;
}

export interface Distribution<K extends string> {
  categories: CategoryCount<K>[];
  /** Total units counted (victims for ages, incidents otherwise). */
  total: number;
  /** Units whose value is known (the denominator for shares). */
  known: number;
}

function distribution<K extends string>(
  defs: readonly { key: K; label: string }[],
  values: readonly K[],
  unknownKey: K,
): Distribution<K> {
  const counts = new Map<K, number>(defs.map((d) => [d.key, 0]));
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const categories = defs.map((d) => ({ key: d.key, label: d.label, count: counts.get(d.key) ?? 0 }));
  const unknown = counts.get(unknownKey) ?? 0;
  return { categories, total: values.length, known: values.length - unknown };
}

/**
 * Victim age groups, counted per documented victim (the same victims as the
 * overview's victim total). Incidents with an unknown number of victims are
 * not included and are reported separately.
 */
export function ageDistribution(scoped: readonly PublicCase[]): Distribution<AgeGroupKey> {
  return distribution(AGE_GROUPS, scoped.flatMap((c) => c.victimAgeGroups), "unknown");
}

/** Relationship between victim and perpetrator, counted per incident. */
export function relationshipDistribution(scoped: readonly PublicCase[]): Distribution<RelationshipKey> {
  return distribution(RELATIONSHIPS, scoped.map((c) => relationshipKeyOf(c.relationship)), "unknown");
}

export function areaDistribution(scoped: readonly PublicCase[]): Distribution<AreaKey> {
  return distribution(AREAS, scoped.map((c) => c.areaType ?? "unknown"), "unknown");
}

export interface TriStateCount {
  yes: number;
  no: number;
  unknown: number;
  total: number;
}

export function triStateCount(scoped: readonly PublicCase[], value: (c: PublicCase) => boolean | null): TriStateCount {
  const out = { yes: 0, no: 0, unknown: 0, total: scoped.length };
  for (const c of scoped) {
    const v = value(c);
    if (v === null) out.unknown += 1;
    else if (v) out.yes += 1;
    else out.no += 1;
  }
  return out;
}

export const ADDITIONAL_INDICATORS = [
  {
    key: "intimatePartner",
    label: "Autor partener actual sau fost partener",
    value: (c: PublicCase) => isIntimatePartner(c.relationship),
  },
  {
    key: "previousViolence",
    label: "Violență domestică raportată anterior",
    value: (c: PublicCase) => c.previousViolenceReported,
  },
  {
    key: "protectionOrder",
    label: "Ordin de protecție emis anterior",
    value: (c: PublicCase) => c.protectionOrderIssued,
  },
  {
    key: "previousThreats",
    label: "Amenințări documentate anterior",
    value: (c: PublicCase) => c.previousThreatsDocumented,
  },
] as const;

// ---------------------------------------------------------------------------
// Privacy and presentation helpers
// ---------------------------------------------------------------------------

/** Demographic counts from 1 to this value minus one are shown as a range. */
export const SMALL_COUNT_THRESHOLD = 3;

/**
 * Whether a demographic count must be suppressed: minors are always
 * protected, and every small group is protected when the scope is a single
 * county (where a small count can point to an identifiable person).
 */
export function isSuppressed(count: number, opts: { minorGroup?: boolean; narrowScope: boolean }): boolean {
  if (count <= 0 || count >= SMALL_COUNT_THRESHOLD) return false;
  return Boolean(opts.minorGroup) || opts.narrowScope;
}

/** Share rounded to whole percent; `null` when the denominator is zero. */
export function share(count: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((count / denominator) * 100);
}

/** Newest case date in the scope, useful for "date până la" captions. */
export function latestReferenceDate(scoped: readonly PublicCase[]): string | null {
  return sortByRecency(scoped)[0]?.referenceDate ?? null;
}

/**
 * Incidents from 1 January up to the cut-off's day and month, for every
 * year: the fair way to compare a partial current year with earlier years.
 */
export function equivalentPeriodCounts(
  cases: readonly PublicCase[],
  county: CountyCode | null,
  years: readonly number[],
  cutoff: string,
): { throughMonthDay: string; counts: { year: number; count: number }[] } {
  let throughMonthDay = cutoff.slice(5);
  if (throughMonthDay === "02-29") throughMonthDay = "02-28";
  return {
    throughMonthDay,
    counts: years.map((year) => ({
      year,
      count: filterScope(cases, { period: { kind: "year", year }, county }).filter((c) => onOrBefore(c, throughMonthDay)).length,
    })),
  };
}
