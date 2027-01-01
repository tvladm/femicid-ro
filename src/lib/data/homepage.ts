import "server-only";
import { cacheLife } from "next/cache";
import type { CountryKey } from "@/lib/geography/countries";
import { casesOfCountry } from "@/lib/statistics/aggregate";
import { buildPeriodOptions, defaultPeriod, periodKey, type PeriodKey, type PeriodOption, type YearRange } from "@/lib/statistics/periods";
import type { DatasetMeta } from "@/types/case";
import { getPublishedData } from "./published";
import type { PublicCase } from "./public-case";

export interface HomepageData {
  meta: DatasetMeta;
  /** The country's published cases (client-safe projection), newest first. */
  cases: PublicCase[];
  periodOptions: PeriodOption[];
  initialPeriod: PeriodKey;
  currentYear: number;
  range: YearRange | null;
}

/** Everything the map page of a country needs, computed on the server and cached hourly. */
export async function getHomepageData(country: CountryKey): Promise<HomepageData> {
  "use cache";
  cacheLife("hours");

  const { meta, cases: all, currentYear } = await getPublishedData();
  const { cases, years, range } = casesOfCountry(all, country);
  return {
    meta,
    cases,
    periodOptions: buildPeriodOptions(years, currentYear),
    initialPeriod: periodKey(defaultPeriod(years, currentYear)),
    currentYear,
    range,
  };
}
