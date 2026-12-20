import "server-only";
import { cacheLife } from "next/cache";
import { currentYearInBucharest } from "@/lib/formatting/dates";
import { buildPeriodOptions, type PeriodOption } from "@/lib/statistics/periods";
import { sortByRecency, yearRange, yearsWithData } from "@/lib/statistics/aggregate";
import type { YearRange } from "@/lib/statistics/periods";
import type { DatasetMeta } from "@/types/case";
import { getCaseRepository } from "./repository";
import { toPublicCase, type PublicCase } from "./public-case";

export interface HomepageData {
  meta: DatasetMeta;
  /** All published cases (client-safe projection), newest first. */
  cases: PublicCase[];
  periodOptions: PeriodOption[];
  currentYear: number;
  range: YearRange | null;
}

/**
 * Everything the homepage needs, computed on the server and cached. The
 * current year depends on the clock, so the result is revalidated hourly.
 */
export async function getHomepageData(): Promise<HomepageData> {
  "use cache";
  cacheLife("hours");

  const { meta, cases } = await getCaseRepository().getPublishedDataset();
  const publicCases = sortByRecency(cases.map(toPublicCase));
  const currentYear = currentYearInBucharest();
  return {
    meta,
    cases: publicCases,
    periodOptions: buildPeriodOptions(yearsWithData(publicCases), currentYear),
    currentYear,
    range: yearRange(publicCases),
  };
}
