import { archiveHref } from "@/lib/archive/filters";
import { ROMANIAN_MONTHS, formatRomanianDate } from "@/lib/formatting/dates";
import { CASE_NOUN, formatNumber, formatQuantity } from "@/lib/formatting/plural";
import { capitalize } from "@/lib/formatting/text";
import { MONTH_LABELS, chartScale, formatDecimal } from "@/lib/statistics/chart";
import { dayLabel } from "@/lib/statistics/csv";
import { monthFinding } from "@/lib/statistics/findings";
import type { StatisticsReport } from "@/lib/statistics/report";
import type { MonthPoint } from "@/lib/statistics/stats";
import { ColumnChart } from "./ColumnChart";
import type { Mark } from "./marks";
import { DataTable, StatPanel } from "./StatPanel";

/** "Pe luni": cases per month; with all years selected, one chart per year on the same scale. */
export function MonthsPanel({
  report,
  currentYear,
  cutoff,
  onDownload,
}: {
  report: StatisticsReport;
  currentYear: number;
  cutoff: string;
  onDownload: () => void;
}) {
  const { period, country, county, years, overview, comparison, undated } = report;
  const shown = years.filter((y) => period.kind === "all" || y.year === period.year);
  const points = shown.flatMap((y) => y.months);
  const finding = monthFinding(
    points.toSorted((a, b) => a.key.localeCompare(b.key)),
    period,
    currentYear,
  );
  const scale = chartScale(Math.max(0, ...points.map((p) => p.count)));
  const partial = shown.some((y) => y.partial);

  const mark = (p: MonthPoint): Mark => {
    const name = `${ROMANIAN_MONTHS[p.month - 1]} ${p.year}`;
    return {
      key: p.key,
      label: MONTH_LABELS[p.month - 1],
      count: p.count,
      value: p.available ? formatNumber(p.count) : "",
      drawn: p.available,
      tone: finding.named.has(p.key) ? "named" : "value",
      description: p.available ? `${name}: ${p.count === 0 ? "niciun caz" : formatQuantity(p.count, CASE_NOUN)}` : `${name}: nu există încă date`,
      href: p.count > 0 ? archiveHref({ country, county, year: p.year, month: p.month }) : undefined,
    };
  };

  const notes: string[] = [];
  if (partial) notes.push(`Date până la ${formatRomanianDate(cutoff)}.`);
  if (comparison) {
    notes.push(
      `În ${comparison.fullYear ? "" : "aceeași perioadă din "}${comparison.previousYear}: ${
        comparison.previous === 0 ? "niciun caz" : formatQuantity(comparison.previous, CASE_NOUN)
      }.`,
    );
  }
  if (overview.averagePerMonth !== null && overview.months > 1 && overview.incidents > 1) {
    notes.push(`În medie, ${formatDecimal(overview.averagePerMonth)} cazuri pe lună.`);
  }
  if (undated > 0) notes.push(`${formatQuantity(undated, CASE_NOUN)} fără luna incidentului ${undated === 1 ? "apare" : "apar"} doar în total.`);

  const cutoffDay = dayLabel(cutoff.slice(5));
  return (
    <StatPanel
      title="Câte cazuri am documentat lunar?"
      finding={finding.text}
      notes={notes}
      onDownload={onDownload}
      table={
        <DataTable
          caption="Cazuri pe luni"
          headers={["Luna", ...years.map((y) => String(y.year))]}
          rows={ROMANIAN_MONTHS.map((name, i) => [
            capitalize(name),
            ...years.map((y) => (y.months[i].available ? `${formatNumber(y.months[i].count)}${y.months[i].partial ? "*" : ""}` : "—")),
          ])}
          footer={[
            ["Total", ...years.map((y) => formatNumber(y.count))],
            ...(years.some((y) => y.partial) && years.length > 1 ? [[`Până la ${cutoffDay}*`, ...years.map((y) => formatNumber(y.sameSpan))]] : []),
          ]}
        />
      }
    >
      {overview.incidents > 0 &&
        (period.kind === "year" ? (
          shown.map((y) => <ColumnChart key="year" label={`Cazuri pe luni în ${y.year}`} marks={y.months.map(mark)} scale={scale} />)
        ) : (
          <ol className="space-y-12">
            {shown.map((y) => (
              <li key={y.year}>
                <h3 className="mb-3 flex items-baseline gap-3">
                  <span className="title-small">{y.year}</span>
                  <span className="text-[1rem] text-ink-2">{y.count === 0 ? "niciun caz" : formatQuantity(y.count, CASE_NOUN)}</span>
                </h3>
                <ColumnChart label={`Cazuri pe luni în ${y.year}`} marks={y.months.map(mark)} scale={scale} short />
              </li>
            ))}
          </ol>
        ))}
    </StatPanel>
  );
}
