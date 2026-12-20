import { WORKFLOW_STATUS_LABELS } from "@/lib/admin/workflow";
import type { WorkflowStatus } from "@/lib/admin/validation";

const STYLES: Record<WorkflowStatus, string> = {
  draft: "border-line-strong bg-wash text-ink-2",
  in_review: "border-ink-2/40 bg-surface text-ink",
  published: "border-burgundy/30 bg-burgundy-soft text-burgundy-dark",
  unpublished: "border-line-strong bg-surface text-muted",
  merged: "border-line bg-surface text-muted",
};

export function StatusBadge({ status }: { status: WorkflowStatus }) {
  return (
    <span className={`inline-block rounded-xs border px-1.5 py-0.5 text-[0.75rem] font-medium whitespace-nowrap ${STYLES[status]}`}>
      {WORKFLOW_STATUS_LABELS[status]}
    </span>
  );
}
