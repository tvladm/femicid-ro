import { ROMANIAN_MONTHS, formatRomanianDate } from "@/lib/formatting/dates";
import { COUNTRIES, getRegion } from "@/lib/geography/countries";
import { stripDiacritics } from "@/lib/geography/counties";
import type { YearRange } from "./periods";
import type { StatisticsReport } from "./report";
import { ADDITIONAL_INDICATORS, isSuppressed } from "./stats";

/**
 * Aggregated, anonymized CSV export for /statistici. Only counts per
 * category are exported, never individual cases; small demographic groups are
 * written as "<3" under the same rule as on the page.
 */

export interface CsvRow {
  section: string;
  category: string;
  /** Count, or a suppressed marker such as "<3". */
  value: number | string;
  /** Denominator the count belongs to (e.g. victims with a known age). */
  denominator?: number | null;
  note?: string;
}

export const CSV_HEADERS = ["sectiune", "categorie", "valoare", "numitor", "nota"] as const;

/** RFC 4180 quoting; also neutralizes spreadsheet formula injection. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: readonly CsvRow[]): string {
  const lines = [CSV_HEADERS.join(",")];
  for (const r of rows) {
    lines.push([r.section, r.category, r.value, r.denominator ?? "", r.note ?? ""].map(csvCell).join(","));
  }
  // BOM so spreadsheet applications read Romanian diacritics correctly.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/** "12-15" → "15 decembrie". */
export function dayLabel(monthDay: string): string {
  const [month, day] = monthDay.split("-").map(Number);
  return `${day} ${ROMANIAN_MONTHS[month - 1]}`;
}

interface CsvContext {
  range: YearRange | null;
  cutoff: string;
  isDemo: boolean;
}

/** All figures of one selection, with the same suppression as on the page. */
export function statisticsCsvRows(report: StatisticsReport, { range, cutoff, isDemo }: CsvContext): CsvRow[] {
  const { period, country, county, overview, years, ranking, ages, relationships, areas, indicators } = report;
  const { name: countryName, noun } = COUNTRIES[country];
  const cutoffYear = Number(cutoff.slice(0, 4));
  const partialYear = cutoff.slice(5) < "12-31";
  const value = (count: number, minorGroup = false) => (isSuppressed(count, { minorGroup, narrowScope: county !== null }) ? "<3" : count);
  const periodText =
    period.kind === "year"
      ? `${period.year}${period.year === cutoffYear && partialYear ? ` (până la ${formatRomanianDate(cutoff)})` : ""}`
      : range
        ? `${range.first} – ${formatRomanianDate(cutoff)}`
        : "toată perioada";

  return [
    { section: "meta", category: "sursa", value: isDemo ? "DATE DEMONSTRATIVE FICTIVE - nu descriu cazuri reale" : "femicid.ro" },
    { section: "meta", category: "perioada", value: periodText },
    { section: "meta", category: "tara", value: countryName },
    { section: "meta", category: stripDiacritics(noun.one), value: county ? getRegion(county).name : "toate" },
    { section: "meta", category: "date_pana_la", value: cutoff },
    {
      section: "meta",
      category: "nota",
      value: "Cazuri documentate din surse publice; nu reprezintă numărul total al femicidelor. Valorile mici apar ca <3, ca să nu scoată în evidență o singură persoană.",
    },
    { section: "prezentare", category: "incidente", value: overview.incidents },
    { section: "prezentare", category: "victime", value: overview.victims, note: `${overview.incidentsWithUnknownVictimCount} incidente cu număr necunoscut de victime` },
    { section: "prezentare", category: "luni_acoperite", value: overview.months },
    ...years
      .filter((y) => period.kind === "all" || y.year === period.year)
      .flatMap((y) => y.months)
      .filter((m) => m.available)
      .map((m) => ({ section: "pe_luni", category: m.key, value: m.count, note: m.partial ? "lună incompletă" : "" })),
    ...years.map((y) => ({ section: "pe_ani", category: String(y.year), value: y.count, note: y.partial ? `an incomplet, până la ${cutoff}` : "" })),
    ...years.map((y) => ({ section: "perioade_echivalente", category: String(y.year), value: y.sameSpan, note: `1 ianuarie – ${dayLabel(cutoff.slice(5))}` })),
    ...ranking.map((r) => ({ section: stripDiacritics(noun.many), category: getRegion(r.code).name, value: r.count })),
    ...ages.categories.map((c) => ({
      section: "varsta_victime",
      category: c.label,
      value: value(c.count, c.key === "under18"),
      denominator: c.key === "unknown" ? ages.total : ages.known,
    })),
    ...relationships.categories.map((c) => ({
      section: "relatie_autor",
      category: c.label,
      value: value(c.count),
      denominator: c.key === "unknown" ? relationships.total : relationships.known,
    })),
    ...areas.categories.map((c) => ({ section: "mediu", category: c.label, value: value(c.count), denominator: c.key === "unknown" ? areas.total : areas.known })),
    ...ADDITIONAL_INDICATORS.flatMap(({ key }) => {
      const t = indicators[key];
      return [
        { section: key, category: "da", value: value(t.yes), denominator: t.yes + t.no },
        { section: key, category: "nu", value: value(t.no), denominator: t.yes + t.no },
        { section: key, category: "informatie_indisponibila", value: t.unknown, denominator: t.total },
      ];
    }),
  ];
}
