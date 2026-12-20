"use client";

import { useActionState } from "react";
import { updateSettingsAction } from "@/app/admin/actions";
import { Alert, Button, CONTROL, TextField } from "./ui";

export function SettingsForm({ coverageStart, coverageGaps }: { coverageStart: string | null; coverageGaps: string }) {
  const [state, save, pending] = useActionState(updateSettingsAction, {});
  return (
    <form action={save} className="grid gap-6" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.message && <Alert tone="success">{state.message}</Alert>}
      <TextField
        id="coverageStart"
        name="coverageStart"
        type="date"
        label="Începutul monitorizării sistematice"
        hint="Cazurile anterioare acestei date pot fi publicate, dar statisticile tratează perioada dinainte ca neacoperită."
        defaultValue={coverageStart ?? ""}
        error={state.fieldErrors?.coverageStart}
        className="max-w-[16rem]"
        required
      />
      <div>
        <label htmlFor="coverageGaps" className="block text-[0.875rem] font-medium text-ink">
          Județe fără monitorizare sistematică
        </label>
        <textarea
          id="coverageGaps"
          name="coverageGaps"
          rows={4}
          defaultValue={coverageGaps}
          placeholder="2024: MH, SJ"
          aria-describedby="coverageGaps-desc"
          className={`${CONTROL} mt-1.5 max-w-[28rem] py-2 font-mono text-[0.875rem]`}
        />
        <p id="coverageGaps-desc" className={`mt-1.5 text-[0.8125rem] ${state.fieldErrors?.coverageGaps ? "text-burgundy" : "text-muted"}`}>
          {state.fieldErrors?.coverageGaps ?? "Un rând pe an: anul, două puncte, codurile județelor separate prin virgulă. Sunt afișate public ca lipsă de acoperire."}
        </p>
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Se salvează…" : "Salvează setările"}
        </Button>
      </div>
    </form>
  );
}
