import { formatRomanianDate } from "./dates";
import { CASE_NOUN, formatNumber, formatQuantity } from "./plural";
import { getCounty, type CountyCode } from "@/lib/geography/counties";
import { periodPhrase, type Period, type YearRange } from "@/lib/statistics/periods";
import type { PeriodComparison } from "@/lib/statistics/stats";

/**
 * Grammatically correct Romanian sentences built from computed numbers.
 * Returned in parts so the interface can emphasise the quantity.
 */
export interface SentenceParts {
  before: string;
  emphasis: string;
  after: string;
}

export function nationalSummary(
  total: number,
  period: Period,
  currentYear: number,
  range: YearRange | null,
): SentenceParts {
  const tail = " de femicid în România.";
  if (period.kind === "all") {
    if (!range || total === 0) {
      return { before: "Nu a fost documentat încă ", emphasis: "niciun caz", after: tail };
    }
    const verb = total === 1 ? "a fost documentat" : "au fost documentate";
    const start = range.first === currentYear ? `În ${currentYear}` : `Din ${range.first} până în prezent`;
    return { before: `${start} ${verb} `, emphasis: formatQuantity(total, CASE_NOUN), after: tail };
  }

  const ongoing = period.year === currentYear;
  if (total === 0) {
    return {
      before: `În ${period.year} nu a fost documentat${ongoing ? " până în prezent" : ""} `,
      emphasis: "niciun caz",
      after: tail,
    };
  }
  const verb = total === 1 ? "a fost documentat" : "au fost documentate";
  return {
    before: `În ${period.year}${ongoing ? ", până în prezent," : ""} ${verb} `,
    emphasis: formatQuantity(total, CASE_NOUN),
    after: tail,
  };
}

/** "4 cazuri documentate în 2026" · "1 caz documentat în 2026" · "Niciun caz documentat în 2026". */
export function countyCountPhrase(count: number, period: Period, range: YearRange | null): string {
  const when = periodPhrase(period, range);
  if (count === 0) return `Niciun caz documentat ${when}`;
  const adjective = count === 1 ? "documentat" : "documentate";
  return `${formatQuantity(count, CASE_NOUN)} ${adjective} ${when}`;
}

/**
 * Opening sentence of the statistics page: what was documented in the
 * selection and, for a single year, the same calendar span one year earlier.
 * "Din 1 ianuarie până la 15 decembrie 2026 au fost documentate 46 de cazuri,
 * față de 45 în aceeași perioadă din 2025."
 */
export function statisticsLead({
  total,
  period,
  county,
  range,
  cutoff,
  comparison,
}: {
  total: number;
  period: Period;
  county: CountyCode | null;
  range: YearRange | null;
  /** Last day covered by the data ("YYYY-MM-DD"). */
  cutoff: string;
  comparison: PeriodComparison | null;
}): SentenceParts {
  const until = formatRomanianDate(cutoff);
  const partial = period.kind === "year" && period.year === Number(cutoff.slice(0, 4)) && cutoff.slice(5) < "12-31";
  const when =
    period.kind === "all"
      ? range
        ? `din ${range.first} până la ${until}`
        : `până la ${until}`
      : partial
        ? `din 1 ianuarie până la ${until}`
        : `în ${period.year}`;
  const where = county ? `în ${getCounty(county).locative}, ` : "";
  const verb = total === 0 ? "nu a fost documentat" : total === 1 ? "a fost documentat" : "au fost documentate";
  const before = `${where}${when} ${verb} `;
  return {
    before: before.charAt(0).toUpperCase() + before.slice(1),
    emphasis: total === 0 ? "niciun caz" : formatQuantity(total, CASE_NOUN),
    after: comparison
      ? `, față de ${formatNumber(comparison.previous)} în ${comparison.fullYear ? "" : "aceeași perioadă din "}${comparison.previousYear}.`
      : ".",
  };
}

/** Plain-text version of a sentence (for metadata and screen readers). */
export function sentenceToText(parts: SentenceParts): string {
  return `${parts.before}${parts.emphasis}${parts.after}`;
}
