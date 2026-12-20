import type { PartialDate } from "@/types/case";

/**
 * Centralized Romanian date formatting.
 *
 * Dates are stored as calendar strings (already in Europe/Bucharest local
 * time), so formatting is done without `Date` objects to avoid timezone
 * shifts between server and browser and to guarantee identical output during
 * hydration.
 */

export const TIME_ZONE = "Europe/Bucharest";

export const ROMANIAN_MONTHS = [
  "ianuarie",
  "februarie",
  "martie",
  "aprilie",
  "mai",
  "iunie",
  "iulie",
  "august",
  "septembrie",
  "octombrie",
  "noiembrie",
  "decembrie",
] as const;

const ISO_DATE = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/;

function parse(value: string): { year: number; month?: number; day?: number } {
  const m = ISO_DATE.exec(value);
  if (!m) throw new Error(`Invalid calendar date: ${value}`);
  return {
    year: Number(m[1]),
    month: m[2] ? Number(m[2]) : undefined,
    day: m[3] ? Number(m[3]) : undefined,
  };
}

/** "2026-12-14" → "14 decembrie 2026"; "2026-12" → "decembrie 2026"; "2026" → "2026". */
export function formatRomanianDate(value: string): string {
  const { year, month, day } = parse(value);
  if (month === undefined) return String(year);
  const monthName = ROMANIAN_MONTHS[month - 1];
  if (!monthName) throw new Error(`Invalid month in date: ${value}`);
  if (day === undefined) return `${monthName} ${year}`;
  return `${day} ${monthName} ${year}`;
}

export function formatPartialDate(date: PartialDate): string {
  return formatRomanianDate(date.value);
}

/** Machine-readable value for the <time datetime> attribute. */
export function toDateTimeAttribute(value: string): string {
  return value;
}

export function yearOf(value: string): number {
  return parse(value).year;
}

/** Current calendar date in Europe/Bucharest as "YYYY-MM-DD". */
export function todayInBucharest(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function currentYearInBucharest(now: Date = new Date()): number {
  return yearOf(todayInBucharest(now));
}

/** Timestamp in Europe/Bucharest for the administration area, e.g. "20 dec. 2026, 14:05". */
export function formatRomanianDateTime(value: Date): string {
  return new Intl.DateTimeFormat("ro-RO", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}
