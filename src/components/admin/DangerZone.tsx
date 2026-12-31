"use client";

import Link from "next/link";
import { useActionState } from "react";
import { deleteDraftAction, mergeAction, unmergeAction } from "@/app/admin/actions";
import { formatPartialDate } from "@/lib/formatting/dates";
import type { AdminCaseListItem } from "@/lib/admin/cases";
import { Alert, Button, TextField } from "./ui";
import { StatusBadge } from "./StatusBadge";

export function MergePanel({ caseId, version, candidates }: { caseId: string; version: number; candidates: AdminCaseListItem[] }) {
  const [state, merge, pending] = useActionState(mergeAction, {});
  return (
    <form action={merge} className="grid gap-4" noValidate>
      <input type="hidden" name="id" value={caseId} />
      <input type="hidden" name="version" value={version} />
      <p className="text-[0.9375rem] leading-relaxed text-ink-2">
        Dacă acest caz descrie același incident ca un alt caz, uniți-l în acela: sursele se mută în cazul ales, iar acest caz rămâne în
        arhiva administrativă cu statutul „Unit cu alt caz” și nu mai este numărat. Verificați apoi manual detaliile cazului final.
      </p>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {candidates.length > 0 && (
        <fieldset>
          <legend className="text-[0.875rem] font-medium text-ink">Posibile duplicate (același județ și aceeași lună)</legend>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {candidates.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-[0.9375rem]">
                <span className="min-w-0">
                  <Link href={`/admin/cazuri/${c.id}`} className="text-ink underline-offset-4 hover:underline">
                    {c.title}
                  </Link>
                  <span className="ml-2 text-[0.8125rem] text-muted">
                    {c.incidentDate && c.incidentDatePrecision ? formatPartialDate({ value: c.incidentDate, precision: c.incidentDatePrecision }) : "dată necunoscută"}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <StatusBadge status={c.workflowStatus} />
                  <code className="text-[0.75rem] text-muted">{c.id}</code>
                </span>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <TextField
        id="targetId"
        name="targetId"
        label="Identificatorul cazului în care se unește"
        hint="Copiați identificatorul din pagina celuilalt caz (de sub titlu) sau din lista de mai sus."
        error={state.fieldErrors?.targetId}
        autoComplete="off"
        spellCheck={false}
        className="sm:max-w-[28rem]"
      />
      <label className="flex items-center gap-2 text-[0.9375rem] text-ink">
        <input type="checkbox" name="confirm" className="size-4 accent-burgundy" /> Confirm că este același incident
      </label>
      {state.fieldErrors?.confirm && <p className="-mt-2 text-[0.8125rem] text-burgundy">{state.fieldErrors.confirm}</p>}
      <div>
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? "Se unesc…" : "Unește cazurile"}
        </Button>
      </div>
    </form>
  );
}

export function UnmergePanel({ caseId, version }: { caseId: string; version: number }) {
  const [state, unmerge, pending] = useActionState(unmergeAction, {});
  return (
    <form action={unmerge} className="mt-3 grid gap-3">
      <input type="hidden" name="id" value={caseId} />
      <input type="hidden" name="version" value={version} />
      <p>Dacă este alt incident, separați-l: își primește înapoi articolele și statutul de dinainte de unire.</p>
      {state.error && <p className="text-burgundy">{state.error}</p>}
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Se separă…" : "Separă cazurile"}
        </Button>
      </div>
    </form>
  );
}

export function DeleteDraftPanel({ caseId, version }: { caseId: string; version: number }) {
  const [state, remove, pending] = useActionState(deleteDraftAction, {});
  return (
    <form action={remove} className="grid gap-3">
      <input type="hidden" name="id" value={caseId} />
      <input type="hidden" name="version" value={version} />
      <p className="text-[0.9375rem] text-ink-2">
        Ciornele create din greșeală, care nu au fost niciodată publicate, pot fi șterse definitiv. Ștergerea rămâne înregistrată în jurnal.
      </p>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <label className="flex items-center gap-2 text-[0.9375rem] text-ink">
        <input type="checkbox" name="confirm" className="size-4 accent-burgundy" /> Confirm ștergerea definitivă a ciornei
      </label>
      <div>
        <Button type="submit" variant="danger" disabled={pending}>
          Șterge ciorna
        </Button>
      </div>
    </form>
  );
}
