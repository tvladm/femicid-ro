import { COUNTRIES, countryOf, type CountryKey, type RegionCode } from "@/lib/geography/countries";
import type { PublicCase } from "@/lib/data/public-case";
import type { CoverageGap } from "@/types/case";
import { defaultPeriod, type Period, type YearRange } from "./periods";

/**
 * Pure, framework-independent aggregation functions. Every number shown in
 * the interface is derived here from the case list — never hardcoded.
 * One case = one incident, regardless of how many articles document it.
 */

export function filterByPeriod(cases: readonly PublicCase[], period: Period): PublicCase[] {
  if (period.kind === "all") return [...cases];
  return cases.filter((c) => c.year === period.year);
}

/** The cases of one country, and the years to offer for it. */
export interface CountryCases {
  cases: PublicCase[];
  /** Years with cases, ascending; those of the whole archive while the country has none. */
  years: number[];
  /** `null` while the country has no cases, which means that collecting them has not started. */
  range: YearRange | null;
}

export function casesOfCountry(cases: readonly PublicCase[], country: CountryKey): CountryCases {
  const own = cases.filter((c) => c.country === country);
  return { cases: own, years: yearsWithData(own.length > 0 ? own : cases), range: yearRange(own) };
}

/** The year each country opens on. */
export type DefaultPeriods = Readonly<Record<CountryKey, Period>>;

/** A country without cases opens on the same year as the whole archive. */
export function defaultPeriods(cases: readonly PublicCase[], currentYear: number): DefaultPeriods {
  const of = (country: CountryKey) => {
    const own = cases.filter((c) => c.country === country);
    return defaultPeriod(own.length > 0 ? own : cases, currentYear);
  };
  return { ro: of("ro"), md: of("md") };
}

/** Number of cases for every region of a country. */
export type RegionCounts = Readonly<Partial<Record<RegionCode, number>>>;

export function countByCounty(cases: readonly PublicCase[], country: CountryKey): RegionCounts {
  const counts: Partial<Record<RegionCode, number>> = Object.fromEntries(COUNTRIES[country].regions.map((r) => [r.code, 0]));
  for (const { countyCode } of cases) if (countyCode) counts[countyCode] = (counts[countyCode] ?? 0) + 1;
  return counts;
}

export interface PeriodSummary {
  /** Number of distinct incidents in the period. */
  total: number;
  /** Incidents with an identified county. */
  assignedToCounty: number;
  /** Incidents whose county is unknown. */
  unassigned: number;
  byCounty: RegionCounts;
}

/** Totals for the cases of one country. */
export function summarize(cases: readonly PublicCase[], period: Period, country: CountryKey): PeriodSummary {
  const inPeriod = filterByPeriod(cases, period);
  const byCounty = countByCounty(inPeriod, country);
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

/** Regions of a country without monitoring coverage for the period (only for single years). */
export function coverageGapsFor(gaps: readonly CoverageGap[], period: Period, country: CountryKey): Set<RegionCode> {
  if (period.kind === "all") return new Set();
  const codes = gaps.find((g) => g.year === period.year)?.countyCodes ?? [];
  return new Set(codes.filter((code) => countryOf(code) === country));
}
