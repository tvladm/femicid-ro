import type { ClassificationStatus, WorkflowStatus } from "./validation";

/**
 * Editorial workflow (pure rules; the data layer enforces them in a
 * transaction, and database constraints repeat the publication rules).
 *
 *   draft ──submit──▶ in_review ──publish──▶ published ──unpublish──▶ unpublished
 *     ▲                  │                                              │
 *     └──return_to_draft─┘◀──────────────return_to_draft────────────────┤
 *                                            published ◀──republish─────┘
 *
 * "merged" is terminal: the case was a duplicate of another case.
 */

export type WorkflowAction = "submit" | "publish" | "return_to_draft" | "unpublish" | "republish";

export const TRANSITIONS: Record<WorkflowAction, { from: readonly WorkflowStatus[]; to: WorkflowStatus }> = {
  submit: { from: ["draft"], to: "in_review" },
  publish: { from: ["in_review"], to: "published" },
  return_to_draft: { from: ["in_review", "unpublished"], to: "draft" },
  unpublish: { from: ["published"], to: "unpublished" },
  republish: { from: ["unpublished"], to: "published" },
};

export const WORKFLOW_ACTION_LABELS: Record<WorkflowAction, string> = {
  submit: "Trimite la verificare",
  publish: "Publică",
  return_to_draft: "Întoarce la ciornă",
  unpublish: "Retrage de pe site",
  republish: "Republică",
};

export const WORKFLOW_STATUS_LABELS: Record<WorkflowStatus, string> = {
  draft: "Ciornă",
  in_review: "În verificare",
  published: "Publicat",
  unpublished: "Retras",
  merged: "Unit cu alt caz",
};

export const CLASSIFICATION_LABELS: Record<ClassificationStatus, string> = {
  meets_criteria: "Îndeplinește criteriile publicate",
  needs_verification: "Necesită verificare suplimentară",
  insufficient_information: "Informații insuficiente",
  excluded: "Exclus",
};

export function availableActions(status: WorkflowStatus): WorkflowAction[] {
  return (Object.keys(TRANSITIONS) as WorkflowAction[]).filter((a) => TRANSITIONS[a].from.includes(status));
}

export interface PublicationCheckInput {
  classificationStatus: ClassificationStatus;
  primaryArticleId: string | null;
  articleCount: number;
  victimCount: number | null;
  victimRows: number;
}

/** Reasons (in Romanian) why a case cannot be published yet; empty when it can. */
export function publicationBlockers(c: PublicationCheckInput): string[] {
  const blockers: string[] = [];
  if (c.classificationStatus !== "meets_criteria") {
    blockers.push("Doar cazurile care îndeplinesc criteriile publicate pot fi publicate. Schimbați clasificarea după verificare.");
  }
  if (c.articleCount === 0 || !c.primaryArticleId) blockers.push("Cazul trebuie să aibă cel puțin o sursă și o sursă principală.");
  if ((c.victimCount ?? 0) !== c.victimRows) blockers.push("Numărul de victime nu corespunde listei de victime.");
  return blockers;
}

export interface TransitionContext {
  actorId: string | null;
  reviewRequestedBy: string | null;
  requireIndependentApproval: boolean;
}

/** Validates a transition; returns an error message or null. */
export function transitionError(
  action: WorkflowAction,
  status: WorkflowStatus,
  check: PublicationCheckInput,
  ctx: TransitionContext,
  reason: string | null,
): string | null {
  if (!TRANSITIONS[action].from.includes(status)) {
    return `Acțiunea „${WORKFLOW_ACTION_LABELS[action]}” nu este disponibilă pentru un caz cu statutul „${WORKFLOW_STATUS_LABELS[status]}”.`;
  }
  if (action === "publish" || action === "republish") {
    const blockers = publicationBlockers(check);
    if (blockers.length) return blockers.join(" ");
  }
  if (action === "publish" && ctx.requireIndependentApproval && ctx.reviewRequestedBy === ctx.actorId) {
    return "Un caz trimis la verificare de dumneavoastră trebuie publicat de un alt administrator.";
  }
  if (action === "unpublish" && !reason) return "Indicați motivul retragerii (rămâne în jurnal).";
  return null;
}

/** Fields whose change is recorded in the audit log, with Romanian labels. */
export const CASE_FIELD_LABELS: Record<string, string> = {
  displayTitle: "Titlu afișat",
  incidentDate: "Data incidentului",
  incidentDatePrecision: "Precizia datei",
  countyCode: "Județ",
  locality: "Localitate",
  areaType: "Mediu",
  victimCount: "Număr de victime",
  victimAges: "Vârstele victimelor",
  perpetratorRelationship: "Relația cu autorul",
  previousViolenceReported: "Violență anterioară raportată",
  protectionOrderIssued: "Ordin de protecție emis",
  previousThreatsDocumented: "Amenințări anterioare documentate",
  classificationStatus: "Clasificare",
  internalNotes: "Note interne",
};

/** Field-level differences {field: {from, to}} between two snapshots. */
/**
 * Free-text moderation fields whose content is never copied into the
 * append-only audit log (it could hold sensitive context that must remain
 * deletable); the log records only whether they were filled in.
 */
export const AUDIT_REDACTED_FIELDS: readonly string[] = ["internalNotes"];
export const AUDIT_REDACTED = "[conținut nedezvăluit]";

function auditValue(key: string, value: unknown): unknown {
  if (value === undefined || value === null || value === "") return null;
  return AUDIT_REDACTED_FIELDS.includes(key) ? AUDIT_REDACTED : value;
}

/** Copy of a field set safe for the audit log (redacted fields replaced). */
export function auditSnapshot<T extends object>(fields: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, auditValue(k, v)]));
}

/** Field-level differences for the audit log (redacted fields: presence only). */
export function diffFields<T extends Record<string, unknown>>(before: T, after: T): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of Object.keys(after)) {
    if (JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)) {
      changes[key] = { from: auditValue(key, before[key]), to: auditValue(key, after[key]) };
    }
  }
  return changes;
}
