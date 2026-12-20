"use client";

import { useActionState } from "react";
import { updateAdministratorAction } from "@/app/admin/actions";
import type { AdminRole } from "@/lib/auth/session";
import { Alert, BUTTON } from "./ui";

export function AdministratorActions({ userId, role, active }: { userId: string; role: AdminRole; active: boolean }) {
  const [state, run, pending] = useActionState(updateAdministratorAction, {});
  return (
    <div className="grid justify-items-end gap-2">
      <form action={run} className="flex flex-wrap justify-end gap-2">
        <input type="hidden" name="userId" value={userId} />
        {active && (
          <button type="submit" name="command" value={role === "admin" ? "make_editor" : "make_admin"} className={BUTTON.secondary} disabled={pending}>
            {role === "admin" ? "Fă editor" : "Fă administrator"}
          </button>
        )}
        <button type="submit" name="command" value={active ? "deactivate" : "reactivate"} className={active ? BUTTON.danger : BUTTON.secondary} disabled={pending}>
          {active ? "Dezactivează" : "Reactivează"}
        </button>
      </form>
      {state.error && <Alert tone="error">{state.error}</Alert>}
    </div>
  );
}
