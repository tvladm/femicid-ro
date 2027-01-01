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

/**
 * The homepage sentence: "În 2026 am documentat 44 de cazuri de femicid în
 * România." The quantity is the emphasised part.
 */
export function nationalSummary(
  total: number,
  period: Period,
  currentYear: number,
  range: YearRange | null,
  country = "România",
): SentenceParts {
  const after = ` de femicid în ${country}.`;
  const emphasis = total === 0 ? "niciun caz" : total === 1 ? "un caz" : formatQuantity(total, CASE_NOUN);
  const verb = total === 0 ? "nu am documentat" : "am documentat";

  if (period.kind === "year") {
    const yet = total === 0 && period.year === currentYear ? " până acum" : "";
    return { before: `În ${period.year} ${verb}${yet} `, emphasis, after };
  }
  if (!range || total === 0) return { before: "Nu am documentat încă ", emphasis: "niciun caz", after };
  // Up to the current year, also while that one has no case yet: it is among the years to choose from.
  const when = range.first === currentYear ? `În ${currentYear}` : `Din ${range.first} până în ${currentYear}`;
  return { before: `${when} ${verb} `, emphasis, after };
}

/**
 * The same for a country whose cases were not collected yet: "Pentru 2026 nu am
 * adăugat încă niciun caz din Republica Moldova." It must not sound as if there
 * had been none.
 */
export function pendingSummary(period: Period, country: string): SentenceParts {
  const before = period.kind === "year" ? `Pentru ${period.year} nu am adăugat încă ` : "Nu am adăugat încă ";
  return { before, emphasis: "niciun caz", after: ` din ${country}.` };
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
