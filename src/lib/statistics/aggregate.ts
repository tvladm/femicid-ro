import { COUNTY_CODES, type CountyCode } from "@/lib/geography/counties";
import type { RegionCode } from "@/lib/geography/map-data";
import type { PublicCase } from "@/lib/data/public-case";
import type { CoverageGap } from "@/types/case";
import type { Period, YearRange } from "./periods";

/**
 * Pure, framework-independent aggregation functions. Every number shown in
 * the interface is derived here from the case list — never hardcoded.
 * One case = one incident, regardless of how many articles document it.
 */

export function filterByPeriod(cases: readonly PublicCase[], period: Period): PublicCase[] {
  if (period.kind === "all") return [...cases];
  return cases.filter((c) => c.year === period.year);
}

export type CountyCounts = Record<CountyCode, number>;

/** Counts of one country's regions; a region that is missing has no cases. */
export type RegionCounts = Readonly<Partial<Record<RegionCode, number>>>;

export function emptyCountyCounts(): CountyCounts {
  return Object.fromEntries(COUNTY_CODES.map((code) => [code, 0])) as CountyCounts;
}

export function countByCounty(cases: readonly PublicCase[]): CountyCounts {
  const counts = emptyCountyCounts();
  for (const c of cases) if (c.countyCode) counts[c.countyCode] += 1;
  return counts;
}

export interface PeriodSummary {
  /** Number of distinct incidents in the period. */
  total: number;
  /** Incidents with an identified county. */
  assignedToCounty: number;
  /** Incidents whose county is unknown. */
  unassigned: number;
  byCounty: CountyCounts;
}

export function summarize(cases: readonly PublicCase[], period: Period): PeriodSummary {
  const inPeriod = filterByPeriod(cases, period);
  const byCounty = countByCounty(inPeriod);
  const assignedToCounty = inPeriod.filter((c) => c.countyCode !== null).length;
  return {
    total: inPeriod.length,
    assignedToCounty,
    unassigned: inPeriod.length - assignedToCounty,
    byCounty,
  };
}

/** Sort key: month-only dates sort after exact dates of the same month (newest first). */
function sortKey(c: PublicCase): string {
  const v = c.referenceDate;
  return v.length === 7 ? `${v}-00` : v.length === 4 ? `${v}-00-00` : v;
}

/** Newest first; ties broken by primary publication date, then id for stability. */
export function sortByRecency(cases: readonly PublicCase[]): PublicCase[] {
  return [...cases].sort(
    (a, b) =>
      sortKey(b).localeCompare(sortKey(a)) ||
      b.primarySource.publishedOn.localeCompare(a.primarySource.publishedOn) ||
      a.id.localeCompare(b.id),
  );
}

export function casesInCounty(cases: readonly PublicCase[], code: RegionCode, period: Period): PublicCase[] {
  return sortByRecency(filterByPeriod(cases, period).filter((c) => c.countyCode === code));
}

export function yearsWithData(cases: readonly PublicCase[]): number[] {
  return [...new Set(cases.map((c) => c.year))].sort((a, b) => a - b);
}

export function yearRange(cases: readonly PublicCase[]): YearRange | null {
  const years = yearsWithData(cases);
  if (years.length === 0) return null;
  return { first: years[0], last: years[years.length - 1] };
}

/** Counties without monitoring coverage for the period (only for single years). */
export function coverageGapsFor(gaps: readonly CoverageGap[], period: Period): Set<CountyCode> {
  if (period.kind === "all") return new Set();
  return new Set(gaps.find((g) => g.year === period.year)?.countyCodes ?? []);
}
