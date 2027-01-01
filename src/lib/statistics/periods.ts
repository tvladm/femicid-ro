/** Time-period selection shared by the map and the statistics page. */

export type Period = { kind: "year"; year: number } | { kind: "all" };

export type PeriodKey = `${number}` | "all";

export interface PeriodOption {
  key: PeriodKey;
  label: string;
  period: Period;
}

export function periodKey(period: Period): PeriodKey {
  return period.kind === "all" ? "all" : (String(period.year) as PeriodKey);
}

export function parsePeriodKey(key: string): Period | null {
  if (key === "all") return { kind: "all" };
  if (/^\d{4}$/.test(key)) return { kind: "year", year: Number(key) };
  return null;
}

/**
 * Options: the current year (always, even without data yet), every earlier
 * year that has data, newest first, then "Toți anii".
 */
export function buildPeriodOptions(yearsWithData: readonly number[], currentYear: number): PeriodOption[] {
  const years = new Set<number>([currentYear]);
  for (const y of yearsWithData) if (y <= currentYear) years.add(y);
  const options: PeriodOption[] = [...years]
    .sort((a, b) => b - a)
    .map((year) => ({ key: String(year) as PeriodKey, label: String(year), period: { kind: "year", year } }));
  options.push({ key: "all", label: "Toți anii", period: { kind: "all" } });
  return options;
}

/** With fewer cases, a year does not say anything about the country yet. */
const MIN_CASES_TO_OPEN_ON = 5;

/**
 * What a page shows first: the newest year with a few cases, so January does
 * not open on an almost empty map. Without one, the newest year with any case.
 */
export function defaultPeriod(cases: readonly { year: number }[], currentYear: number): Period {
  const counts = new Map<number, number>();
  for (const { year } of cases) if (year <= currentYear) counts.set(year, (counts.get(year) ?? 0) + 1);
  const newestFirst = [...counts.keys()].sort((a, b) => b - a);
  const year = newestFirst.find((y) => counts.get(y)! >= MIN_CASES_TO_OPEN_ON) ?? newestFirst[0] ?? currentYear;
  return { kind: "year", year };
}

export interface YearRange {
  first: number;
  last: number;
}

/**
 * Phrase describing the period inside a sentence:
 * "în 2026" · "din 2024 până în prezent".
 */
export function periodPhrase(period: Period, range: YearRange | null): string {
  if (period.kind === "year") return `în ${period.year}`;
  if (!range) return "în total";
  return `din ${range.first} până în prezent`;
}
