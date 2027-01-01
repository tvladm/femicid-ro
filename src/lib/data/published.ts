import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { currentYearInBucharest, todayInBucharest } from "@/lib/formatting/dates";
import { defaultPeriods, sortByRecency, type DefaultPeriods } from "@/lib/statistics/aggregate";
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
  /** All published cases of every country (client-safe projection), newest first. */
  cases: PublicCase[];
  /** Today in Europe/Bucharest ("YYYY-MM-DD"). */
  today: string;
  currentYear: number;
  defaultPeriods: DefaultPeriods;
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

  const dataset = await getCaseRepository().getPublishedDataset();
  const cases = sortByRecency(dataset.cases.map(toPublicCase));
  const currentYear = currentYearInBucharest();
  return { meta: dataset.meta, cases, today: todayInBucharest(), currentYear, defaultPeriods: defaultPeriods(cases, currentYear) };
}
