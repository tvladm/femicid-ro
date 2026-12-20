/**
 * Time-period selection shared by the map, the heading and (later) the
 * statistics page.
 */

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
 * year that has data, newest first, then "Toate perioadele".
 */
export function buildPeriodOptions(yearsWithData: readonly number[], currentYear: number): PeriodOption[] {
  const years = new Set<number>([currentYear]);
  for (const y of yearsWithData) if (y <= currentYear) years.add(y);
  const options: PeriodOption[] = [...years]
    .sort((a, b) => b - a)
    .map((year) => ({ key: String(year) as PeriodKey, label: String(year), period: { kind: "year", year } }));
  options.push({ key: "all", label: "Toate perioadele", period: { kind: "all" } });
  return options;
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
