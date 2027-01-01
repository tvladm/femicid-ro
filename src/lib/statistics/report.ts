import type { AgeGroupKey, AreaKey, RelationshipKey } from "@/lib/classification/categories";
import type { PublicCase } from "@/lib/data/public-case";
import type { CountryKey, RegionCode } from "@/lib/geography/countries";
import type { CoverageGap } from "@/types/case";
import { coverageGapsFor } from "./aggregate";
import type { Period, YearRange } from "./periods";
import {
  ADDITIONAL_INDICATORS,
  ageDistribution,
  areaDistribution,
  casesWithoutMonth,
  compareWithPreviousYear,
  countyRanking,
  coveredMonths,
  equivalentPeriodCounts,
  filterScope,
  monthlySeries,
  monthsBetween,
  overview,
  relationshipDistribution,
  triStateCount,
  yearlySeries,
  type CountyCount,
  type Distribution,
  type MonthPoint,
  type Overview,
  type PeriodComparison,
  type TriStateCount,
  type YearPoint,
} from "./stats";

export interface StatisticsData {
  country: CountryKey;
  /** The country's cases. */
  cases: PublicCase[];
  range: YearRange | null;
  coverageStart: string;
  coverageGaps: CoverageGap[];
  /** Last day covered by the data ("YYYY-MM-DD"). */
  cutoff: string;
}

export interface YearReport extends YearPoint {
  /** Cases up to the same calendar day as the data cut-off. */
  sameSpan: number;
  /** All twelve months; those after the cut-off are marked unavailable. */
  months: MonthPoint[];
}

export type IndicatorKey = (typeof ADDITIONAL_INDICATORS)[number]["key"];

export interface StatisticsReport {
  period: Period;
  country: CountryKey;
  county: RegionCode | null;
  overview: Overview;
  comparison: PeriodComparison | null;
  /** Every monitored year, newest first, whatever the selected period. */
  years: YearReport[];
  /** Cases of the selection whose month is not known. */
  undated: number;
  /** All the regions of the country in the period, whatever the selected one. */
  ranking: CountyCount[];
  /** Cases of the period, in the whole country, without an identified county. */
  unassigned: number;
  noCoverage: ReadonlySet<RegionCode>;
  ages: Distribution<AgeGroupKey>;
  relationships: Distribution<RelationshipKey>;
  areas: Distribution<AreaKey>;
  indicators: Record<IndicatorKey, TriStateCount>;
}

/** Everything the statistics page and its CSV show for one period and county. */
export function buildStatisticsReport(data: StatisticsData, period: Period, county: RegionCode | null): StatisticsReport {
  const { country, cases, range, coverageStart, coverageGaps, cutoff } = data;
  const scope = { period, county };
  const scoped = filterScope(cases, scope);
  const inPeriod = filterScope(cases, { period, county: null });

  const yearly = yearlySeries(cases, county, range, cutoff);
  const sameSpan = equivalentPeriodCounts(cases, county, yearly.map((y) => y.year), cutoff).counts;
  const years = yearly
    .map((y, i) => {
      const yearPeriod: Period = { kind: "year", year: y.year };
      return {
        ...y,
        sameSpan: sameSpan[i].count,
        months: monthlySeries(
          filterScope(cases, { period: yearPeriod, county }),
          coveredMonths(yearPeriod, coverageStart, cutoff),
          cutoff,
          monthsBetween(`${y.year}-01`, `${y.year}-12`),
        ),
      };
    })
    .reverse();

  return {
    period,
    country,
    county,
    overview: overview(scoped, coveredMonths(period, coverageStart, cutoff).length),
    comparison: compareWithPreviousYear(cases, scope, range, cutoff),
    years,
    undated: casesWithoutMonth(scoped),
    ranking: countyRanking(inPeriod, country),
    unassigned: inPeriod.filter((c) => c.countyCode === null).length,
    noCoverage: coverageGapsFor(coverageGaps, period, country),
    ages: ageDistribution(scoped),
    relationships: relationshipDistribution(scoped),
    areas: areaDistribution(scoped),
    indicators: Object.fromEntries(ADDITIONAL_INDICATORS.map((ind) => [ind.key, triStateCount(scoped, ind.value)])) as Record<
      IndicatorKey,
      TriStateCount
    >,
  };
}
