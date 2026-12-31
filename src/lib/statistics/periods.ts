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

/**
 * What a page shows first: the newest year with at least one case, so the
 * first days of January do not open on an empty map.
 */
export function defaultPeriod(yearsWithData: readonly number[], currentYear: number): Period {
  const years = yearsWithData.filter((y) => y <= currentYear);
  return { kind: "year", year: years.length > 0 ? Math.max(...years) : currentYear };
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
