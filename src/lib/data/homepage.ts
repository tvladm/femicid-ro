import "server-only";
import { cacheLife } from "next/cache";
import { buildPeriodOptions, defaultPeriod, periodKey, type PeriodKey, type PeriodOption, type YearRange } from "@/lib/statistics/periods";
import type { DatasetMeta } from "@/types/case";
import { getPublishedData } from "./published";
import type { PublicCase } from "./public-case";

export interface HomepageData {
  meta: DatasetMeta;
  /** All published cases (client-safe projection), newest first. */
  cases: PublicCase[];
  periodOptions: PeriodOption[];
  initialPeriod: PeriodKey;
  currentYear: number;
  range: YearRange | null;
}

/** Everything the homepage needs, computed on the server and cached hourly. */
export async function getHomepageData(): Promise<HomepageData> {
  "use cache";
  cacheLife("hours");

  const { meta, cases, years, currentYear, range } = await getPublishedData();
  return {
    meta,
    cases,
    periodOptions: buildPeriodOptions(years, currentYear),
    initialPeriod: periodKey(defaultPeriod(years, currentYear)),
    currentYear,
    range,
  };
}
