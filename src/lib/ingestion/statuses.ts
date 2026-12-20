/** Candidate statuses (pure; shared by the pipeline, review actions and pages). */

export const REVIEWABLE = ["pending_review", "likely_irrelevant", "needs_verification", "saved"] as const;
/** The same list for SQL parameters (`status = any($n::text[])`). */
export const REVIEWABLE_STATUSES: string[] = [...REVIEWABLE];

export type CandidateStatus = "queued" | (typeof REVIEWABLE)[number] | "approved" | "associated" | "rejected" | "failed";

export function isReviewable(status: string): boolean {
  return (REVIEWABLE as readonly string[]).includes(status);
}
