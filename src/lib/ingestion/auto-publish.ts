import type { DuplicateMatch } from "./dedup";
import type { Extraction } from "./extraction";

/**
 * Automatic decisions on the AI's "femicide" verdict (owner's choice, 23
 * December 2026): the AI publishes on its own, the owner checks the published
 * cases periodically and withdraws the wrong ones.
 *
 * Only a clear verdict is acted on. Everything else stays in "De analizat"
 * for an editor: the rule-based analyser's results, attempts and unclear
 * outcomes, follow-ups and older cases without a matching case, articles
 * about several incidents, an unknown county, and any uncertain duplicate
 * (a weak match is never merged automatically).
 */

export type AutoDecision =
  | { kind: "publish" }
  | { kind: "associate"; caseId: string }
  | { kind: "none"; reason: string };

export function autoDecision(extraction: Extraction, method: "heuristic" | "anthropic", duplicates: DuplicateMatch[]): AutoDecision {
  if (method !== "anthropic") return { kind: "none", reason: "analiza nu a fost făcută de AI" };
  if (extraction.classification !== "possible_femicide") return { kind: "none", reason: "AI-ul nu este sigur că este un femicid" };
  if (extraction.incident_type !== "completed_homicide") return { kind: "none", reason: "nu este un omor consumat" };
  if (extraction.multiple_incidents) return { kind: "none", reason: "articolul relatează mai multe incidente" };
  if (!extraction.county) return { kind: "none", reason: "județul nu este cunoscut" };

  // An article about a case already recorded is added to it, whatever its report type.
  const strongCases = duplicates.filter((d) => d.kind === "case" && d.strong);
  if (strongCases.length === 1) return { kind: "associate", caseId: strongCases[0].id };
  if (strongCases.length > 1) return { kind: "none", reason: "seamănă cu mai multe cazuri existente" };

  if (extraction.report_type !== "new_incident") return { kind: "none", reason: "relatare ulterioară sau despre un caz mai vechi" };
  // Strong matches with other articles are grouped and published together; a
  // weaker resemblance to anything is left to an editor.
  if (duplicates.some((d) => !d.strong)) return { kind: "none", reason: "posibil duplicat" };
  return { kind: "publish" };
}
