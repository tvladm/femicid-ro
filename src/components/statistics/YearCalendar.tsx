import Link from "next/link";
import { archiveHref } from "@/lib/archive/filters";
import { ROMANIAN_MONTHS } from "@/lib/formatting/dates";
import { CASE_NOUN, formatNumber, formatQuantity } from "@/lib/formatting/plural";
import type { CountyCode } from "@/lib/geography/counties";
import { MONTH_ABBREVIATIONS } from "@/lib/statistics/chart";
import type { MonthPoint } from "@/lib/statistics/stats";
import { UnitColumn } from "./Units";

export interface CalendarYear {
  year: number;
  count: number;
  /** The year is not complete in the data. */
  partial: boolean;
  /** Cases up to the same calendar day as the data cut-off. */
  sameSpan: number;
  months: MonthPoint[];
}

const COLUMN_HEIGHT = 132;

/**
 * One row per year and one column per month; every mark is a case. Shows the
 * months, the yearly totals and the fair comparison with the current year in
 * a single figure. Months with cases link to them in the archive.
 */
export function YearCalendar({
  years,
  county,
  emphasisYear,
  cutoffLabel,
}: {
  years: CalendarYear[];
  county: CountyCode | null;
  /** Year being read; the others are context. `null` reads all of them. */
  emphasisYear: number | null;
  /** "15 decembrie" while the current year is incomplete, otherwise `null`. */
  cutoffLabel: string | null;
}) {
  const max = Math.max(1, ...years.flatMap((y) => y.months.map((m) => m.count)));
  return (
    <ol className="space-y-9 sm:space-y-10">
      {years.map((y) => (
        <li key={y.year} className="md:grid md:grid-cols-[10rem_minmax(0,1fr)] md:items-end md:gap-6">
          <div className="mb-4 flex flex-wrap items-baseline gap-x-3 md:mb-0 md:block md:pb-5">
            <h3 className="font-display text-[1.75rem] leading-none text-ink">{y.year}</h3>
            <p className="text-[0.9375rem] text-ink md:mt-2">{formatQuantity(y.count, CASE_NOUN)}</p>
            {cutoffLabel && (
              <p className="text-[0.8125rem] text-muted md:mt-0.5">
                {y.partial ? `până la ${cutoffLabel}` : `${formatNumber(y.sameSpan)} până la ${cutoffLabel}`}
              </p>
            )}
          </div>
          <ol className="grid grid-cols-12 items-end gap-x-1 sm:gap-x-2" aria-label={`Cazuri pe luni în ${y.year}`}>
            {y.months.map((m) => (
              <Month key={m.key} point={m} max={max} county={county} context={emphasisYear !== null && emphasisYear !== y.year} />
            ))}
          </ol>
        </li>
      ))}
    </ol>
  );
}

function Month({ point: m, max, county, context }: { point: MonthPoint; max: number; county: CountyCode | null; context: boolean }) {
  const name = `${ROMANIAN_MONTHS[m.month - 1]} ${m.year}`;
  const label = m.available
    ? `${name}: ${formatQuantity(m.count, CASE_NOUN)}${m.partial ? ", lună incompletă" : ""}`
    : `${name}: date indisponibile`;
  const body = (
    <>
      {m.available && (
        <span aria-hidden className={`tabular mb-1.5 text-[0.8125rem] leading-none ${m.count === 0 ? "text-muted" : "text-ink"}`}>
          {formatNumber(m.count)}
        </span>
      )}
      <UnitColumn count={m.count} max={max} height={COLUMN_HEIGHT} tone={context ? "context" : "case"} />
      <span aria-hidden className={`border-t border-line-strong pt-2 text-[0.6875rem] leading-none sm:text-[0.75rem] ${m.available ? "text-ink-2" : "text-muted"}`}>
        {MONTH_ABBREVIATIONS[m.month - 1]}
      </span>
    </>
  );
  return (
    <li className="min-w-0">
      {m.available && m.count > 0 ? (
        <Link
          href={archiveHref({ county, year: m.year, month: m.month })}
          prefetch={false}
          className="flex flex-col transition-opacity hover:opacity-70"
        >
          <span className="sr-only">{label}. Vezi cazurile</span>
          {body}
        </Link>
      ) : (
        <span className="flex flex-col">
          {body}
          <span className="sr-only">{label}</span>
        </span>
      )}
    </li>
  );
}
