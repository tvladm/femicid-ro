import { daysApart, type DuplicateMatch } from "./dedup";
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
 *
 * One exception, also the owner's choice (31 December 2026): every case on the
 * list of Stop Femicidelor is on the site. An administrator imports an article
 * about it ("listed"), the AI extracts the facts and looks for duplicates, and
 * the case is published whatever the verdict was.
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
  listed = false,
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
  return noCaseDecision(extraction, coverageStart, listed);
}

/** The analysis of an article about a listed case: it counts as a femicide even when the definition says otherwise. */
export function asListed(e: Extraction): Extraction {
  if (e.classification === "possible_femicide") return e;
  return {
    ...e,
    is_candidate: true,
    classification: "possible_femicide",
    notes: [...e.notes, "Analiza nu l-a considerat femicid după definiție. Cazul este publicat pentru că este pe lista Stop Femicidelor."],
  };
}

/** How long after the attack an article can still be the news of her death. */
const LATE_DEATH_DAYS = 180;

/**
 * A listed case whose attack is older than the covered period, while her death
 * was reported within it: Stop Femicidelor counts the day of the death, the
 * archive that of the attack, which would leave the case out. It gets the date
 * of the article, like any case without an incident date. An older killing
 * reported later (a trial, a sentence) stays out.
 */
export function datedByReport(e: Extraction, publishedOn: string | null, coverageStart: string | null): Extraction {
  if (!e.incident_date || !coverageStart || !publishedOn || publishedOn < coverageStart) return e;
  const attack = periodEnd(e.incident_date);
  if (attack >= coverageStart || (daysApart(attack, publishedOn) ?? Infinity) > LATE_DEATH_DAYS) return e;
  return {
    ...e,
    incident_date: null,
    incident_date_precision: null,
    notes: [
      ...e.notes,
      `Atacul a avut loc înainte de perioada acoperită de arhivă (${e.incident_date}), iar decesul a fost relatat după începutul ei. Cazul este pe lista Stop Femicidelor, deci este publicat, cu data articolului.`,
    ],
  };
}

/** A femicide verdict that matches no recorded case. */
export function noCaseDecision(extraction: Extraction, coverageStart: string | null, listed = false): AutoDecision {
  const date = extraction.incident_date;
  if (date && coverageStart && periodEnd(date) < coverageStart) {
    return { kind: "reject", reason: "Incidentul a avut loc înainte de perioada acoperită de arhivă." };
  }
  if (extraction.report_type === "new_incident" || extraction.report_type === "unclear") return { kind: "publish" };
  if (date || listed) return { kind: "publish" };
  return {
    kind: "reject",
    reason: "Relatare ulterioară despre un caz care nu este în arhivă și fără data incidentului: probabil un caz anterior perioadei acoperite.",
  };
}
