"use client";

import { useActionState, useState } from "react";
import { messageAction } from "@/app/admin/actions";
import { Alert, BUTTON, Button } from "./ui";

/** What can be done with a message: answer from one's own e-mail program, mark it as solved, delete it. */
export function MessageActions({ id, email, solved }: { id: string; email: string | null; solved: boolean }) {
  const [state, act, pending] = useActionState(messageAction, {});
  /** Null until "Șterge" is pressed, false after "Renunță": the focus then goes back to the first button. */
  const [deleting, setDeleting] = useState<boolean | null>(null);
  return (
    <form action={act} className="mt-4 flex flex-wrap items-center gap-3">
      <input type="hidden" name="id" value={id} />
      {deleting ? (
        <>
          {/* As tall as a button: the second press of a double click lands here, not on a button. */}
          <p className="flex min-h-11 w-full items-center text-[1rem] text-ink-2">Mesajul nu va mai putea fi recuperat.</p>
          <Button type="submit" name="action" value="delete" variant="danger" disabled={pending}>
            Șterge definitiv
          </Button>
          <Button type="button" variant="secondary" onClick={() => setDeleting(false)} disabled={pending} autoFocus>
            Renunță
          </Button>
        </>
      ) : (
        <>
          {email && (
            <a href={`mailto:${encodeURIComponent(email).replace("%40", "@")}?subject=${encodeURIComponent("Mesajul tău către femicid.ro")}`} className={BUTTON.secondary}>
              Răspunde
            </a>
          )}
          <Button type="submit" name="action" value={solved ? "reopen" : "solve"} variant="secondary" disabled={pending}>
            {solved ? "Mută la cele noi" : "Rezolvat"}
          </Button>
          <Button type="button" variant="danger" onClick={() => setDeleting(true)} disabled={pending} autoFocus={deleting === false}>
            Șterge
          </Button>
        </>
      )}
      {state.error && (
        <div className="w-full">
          <Alert tone="error">{state.error}</Alert>
        </div>
      )}
    </form>
  );
}
