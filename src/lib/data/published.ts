import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { currentYearInBucharest, todayInBucharest } from "@/lib/formatting/dates";
import { sortByRecency, yearRange, yearsWithData } from "@/lib/statistics/aggregate";
import type { YearRange } from "@/lib/statistics/periods";
import type { DatasetMeta } from "@/types/case";
import { getCaseRepository } from "./repository";
import { toPublicCase, type PublicCase } from "./public-case";

/**
 * Cache tag for everything derived from published cases. Administrative
 * actions that change public data call updateTag(PUBLIC_DATA_TAG).
 */
export const PUBLIC_DATA_TAG = "published-cases";

export interface PublishedData {
  meta: DatasetMeta;
  /** All published cases (client-safe projection), newest first. */
  cases: PublicCase[];
  /** Years that contain at least one case, ascending. */
  years: number[];
  range: YearRange | null;
  /** Today in Europe/Bucharest ("YYYY-MM-DD"). */
  today: string;
  currentYear: number;
}

/**
 * The published dataset in its public form, shared by every public page.
 * Depends on the clock (current year, partial-year handling), so it is
 * cached and revalidated hourly.
 */
export async function getPublishedData(): Promise<PublishedData> {
  "use cache";
  cacheLife("hours");
  cacheTag(PUBLIC_DATA_TAG);

  const { meta, cases } = await getCaseRepository().getPublishedDataset();
  const publicCases = sortByRecency(cases.map(toPublicCase));
  return {
    meta,
    cases: publicCases,
    years: yearsWithData(publicCases),
    range: yearRange(publicCases),
    today: todayInBucharest(),
    currentYear: currentYearInBucharest(),
  };
}
