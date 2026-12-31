import { WORKFLOW_STATUS_LABELS } from "@/lib/admin/workflow";
import type { WorkflowStatus } from "@/lib/admin/validation";
import { Badge } from "./ui";

const TONES = { draft: "quiet", in_review: "strong", published: "pink", unpublished: "quiet", merged: "quiet" } as const satisfies Record<WorkflowStatus, string>;

export function StatusBadge({ status }: { status: WorkflowStatus }) {
  return <Badge tone={TONES[status]}>{WORKFLOW_STATUS_LABELS[status]}</Badge>;
}
