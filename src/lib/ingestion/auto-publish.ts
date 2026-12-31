import type { DuplicateMatch } from "./dedup";
import type { Extraction } from "./extraction";

/**
 * The AI's decision is final (owner's choice, 23–24 December 2026): it
 * publishes the femicides it finds, adds later reports to their case, and
 * rejects everything else; the owner checks the published cases periodically
 * and withdraws the wrong ones. Only the rule-based analyser's results (AI
 * off, unavailable or declining) are left to an editor.
 *
 * For a femicide verdict:
 * - a report that clearly matches exactly one recorded case is added to it
 *   (never when they were reported months apart and the day of the killing is
 *   not known for both: see strongMatch in dedup.ts);
 * - any other resemblance to recorded cases is settled by asking the AI
 *   whether it is the same incident ("compare"); a weak score alone never
 *   merges anything; before publishing, the pipeline also asks about other
 *   cases of the same county (casesToCompare in dedup.ts);
 * - with no matching case, a new incident is published, as is a follow-up
 *   whose incident date falls in the covered period; a follow-up or older
 *   report about a case outside the period (or with no date) is rejected.
 */

export type AutoDecision =
  | { kind: "publish" }
  | { kind: "associate"; caseId: string; reason?: string }
  | { kind: "reject"; reason: string }
  | { kind: "compare"; caseIds: string[] }
  | { kind: "none"; reason: string };

/** Last day of a stored incident date (YYYY, YYYY-MM or YYYY-MM-DD). */
function periodEnd(date: string): string {
  if (/^\d{4}$/.test(date)) return `${date}-12-31`;
  if (/^\d{4}-\d{2}$/.test(date)) return `${date}-31`;
  return date;
}

export function autoDecision(
  extraction: Extraction,
  method: "heuristic" | "anthropic",
  duplicates: DuplicateMatch[],
  coverageStart: string | null,
): AutoDecision {
  if (method !== "anthropic") return { kind: "none", reason: "analiza nu a fost făcută de AI" };
  if (extraction.classification === "not_relevant") return { kind: "reject", reason: extraction.classification_reason };
  // Older AI results (before its decision became final) are analysed again instead.
  if (extraction.classification !== "possible_femicide") return { kind: "none", reason: "AI-ul nu a dat un verdict final" };
  if (extraction.incident_type === "attempted_homicide") {
    return { kind: "reject", reason: "Tentativă de omor: victima a supraviețuit. Arhiva documentează femicidele (omoruri consumate)." };
  }

  const cases = duplicates.filter((d) => d.kind === "case");
  const strongCases = cases.filter((d) => d.strong);
  if (strongCases.length === 1 && cases.length === 1) return { kind: "associate", caseId: strongCases[0].id };
  if (cases.length) return { kind: "compare", caseIds: cases.map((d) => d.id) };
  return noCaseDecision(extraction, coverageStart);
}

/** A femicide verdict that matches no recorded case. */
export function noCaseDecision(extraction: Extraction, coverageStart: string | null): AutoDecision {
  const date = extraction.incident_date;
  if (date && coverageStart && periodEnd(date) < coverageStart) {
    return { kind: "reject", reason: "Incidentul a avut loc înainte de perioada acoperită de arhivă." };
  }
  if (extraction.report_type === "new_incident" || extraction.report_type === "unclear") return { kind: "publish" };
  if (date) return { kind: "publish" };
  return {
    kind: "reject",
    reason: "Relatare ulterioară despre un caz care nu este în arhivă și fără data incidentului: probabil un caz anterior perioadei acoperite.",
  };
}
