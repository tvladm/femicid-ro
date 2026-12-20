import { CASE_NOUN, formatQuantity } from "./plural";
import { periodPhrase, type Period, type YearRange } from "@/lib/statistics/periods";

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

/** Plain-text version of a sentence (for metadata and screen readers). */
export function sentenceToText(parts: SentenceParts): string {
  return `${parts.before}${parts.emphasis}${parts.after}`;
}
