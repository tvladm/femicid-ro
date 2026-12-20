import "server-only";
import { cacheLife } from "next/cache";
import { buildPeriodOptions, type PeriodOption } from "@/lib/statistics/periods";
import type { YearRange } from "@/lib/statistics/periods";
import type { DatasetMeta } from "@/types/case";
import { getPublishedData } from "./published";
import type { PublicCase } from "./public-case";

export interface HomepageData {
  meta: DatasetMeta;
  /** All published cases (client-safe projection), newest first. */
  cases: PublicCase[];
  periodOptions: PeriodOption[];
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
    currentYear,
    range,
  };
}
