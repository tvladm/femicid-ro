"use client";

import { useActionState, useState } from "react";
import { transitionAction } from "@/app/admin/actions";
import { WORKFLOW_ACTION_LABELS, type WorkflowAction } from "@/lib/admin/workflow";
import { Alert, BUTTON } from "./ui";

const PRIMARY: WorkflowAction[] = ["publish", "republish", "submit"];

export function WorkflowPanel({
  caseId,
  version,
  actions,
  blockers,
}: {
  caseId: string;
  version: number;
  actions: WorkflowAction[];
  blockers: string[];
}) {
  const [state, run, pending] = useActionState(transitionAction, {});
  const [unpublishing, setUnpublishing] = useState(false);
  if (actions.length === 0) return null;

  return (
    <div className="grid gap-3">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.message && <Alert tone="success">{state.message}</Alert>}
      {blockers.length > 0 && (actions.includes("publish") || actions.includes("republish")) && (
        <Alert>
          <p className="font-medium text-ink">Înainte de publicare:</p>
          <ul className="mt-1 list-disc pl-5">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </Alert>
      )}
      <form action={run} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="id" value={caseId} />
        <input type="hidden" name="version" value={version} />
        {actions
          .filter((a) => a !== "unpublish")
          .map((a) => (
            <button key={a} type="submit" name="action" value={a} disabled={pending} className={PRIMARY.includes(a) ? BUTTON.primary : BUTTON.secondary}>
              {WORKFLOW_ACTION_LABELS[a]}
            </button>
          ))}
        {actions.includes("unpublish") && !unpublishing && (
          <button type="button" className={BUTTON.danger} onClick={() => setUnpublishing(true)}>
            {WORKFLOW_ACTION_LABELS.unpublish}…
          </button>
        )}
        {unpublishing && (
          <div className="grid w-full gap-2 rounded-sm border border-line bg-page p-4">
            <label htmlFor="reason" className="text-[0.875rem] font-medium text-ink">
              Motivul retragerii (obligatoriu, rămâne în jurnal)
            </label>
            <textarea id="reason" name="reason" rows={2} maxLength={1000} required className="w-full rounded-sm border border-line-strong bg-surface px-3 py-2 text-[0.9375rem]" />
            <div className="flex gap-3">
              <button type="submit" name="action" value="unpublish" disabled={pending} className={BUTTON.danger}>
                Confirmă retragerea
              </button>
              <button type="button" className={BUTTON.secondary} onClick={() => setUnpublishing(false)}>
                Renunță
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
