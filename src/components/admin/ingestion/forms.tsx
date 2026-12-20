"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { ActionState } from "@/app/admin/actions";
import {
  associateCandidateAction,
  candidateDecisionAction,
  deleteSourceAction,
  importBatchAction,
  importUrlAction,
  runSyncAction,
  saveIngestionSettingsAction,
  saveSourceAction,
} from "@/app/admin/ingestion-actions";
import { REJECTION_REASONS } from "@/lib/ingestion/labels";
import { Alert, Button, CONTROL, SelectField, TextField } from "../ui";

function Feedback({ state }: { state: ActionState }) {
  if (state.error) {
    return (
      <Alert tone="error">
        {state.error}
        {state.conflictCaseId && (
          <>
            {" "}
            <Link href={`/admin/cazuri/${state.conflictCaseId}`} className="font-medium underline">
              Deschide cazul
            </Link>
          </>
        )}
      </Alert>
    );
  }
  if (state.message) return <Alert tone="success">{state.message}</Alert>;
  return null;
}

function TextArea({ id, label, hint, error, ...props }: { id: string; label: string; hint?: string; error?: string } & React.ComponentProps<"textarea">) {
  return (
    <div>
      <label htmlFor={id} className="block text-[0.875rem] font-medium text-ink">
        {label}
      </label>
      <textarea
        id={id}
        aria-describedby={hint || error ? `${id}-desc` : undefined}
        aria-invalid={error ? true : undefined}
        className={`${CONTROL} mt-1.5 py-2 leading-relaxed`}
        {...props}
      />
      {(hint || error) && (
        <p id={`${id}-desc`} className={`mt-1.5 text-[0.8125rem] ${error ? "text-burgundy" : "text-muted"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

const str = (state: ActionState, key: string, fallback = "") => {
  const v = state.values?.[key];
  return typeof v === "string" ? v : fallback;
};

// ---------------------------------------------------------------------------
// Candidate decisions
// ---------------------------------------------------------------------------

interface CandidateRef {
  id: string;
  version: string;
}

function Hidden({ candidate }: { candidate: CandidateRef }) {
  return (
    <>
      <input type="hidden" name="candidateId" value={candidate.id} />
      <input type="hidden" name="candidateVersion" value={candidate.version} />
    </>
  );
}

export function CandidateDecisions({ candidate, status, reviewNote }: { candidate: CandidateRef; status: string; reviewNote: string | null }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(candidateDecisionAction, {});
  const [rejecting, setRejecting] = useState(false);
  if (status === "failed") {
    return (
      <form action={action} className="grid gap-4">
        <Hidden candidate={candidate} />
        <Feedback state={state} />
        <div>
          <Button type="submit" name="decision" value="requeue" variant="secondary" disabled={pending}>
            {pending ? "Se procesează…" : "Încearcă din nou"}
          </Button>
        </div>
      </form>
    );
  }
  return (
    <div className="grid gap-5">
      <Feedback state={state} />
      <form action={action} className="grid gap-4">
        <Hidden candidate={candidate} />
        <TextArea
          id="note"
          name="note"
          label="Notă internă (opțional)"
          hint="Vizibilă doar administratorilor; nu este copiată în jurnal. Nu notați date personale inutile."
          rows={2}
          maxLength={2000}
          defaultValue={str(state, "note", reviewNote ?? "")}
        />
        <div className="flex flex-wrap gap-3">
          {status !== "needs_verification" && (
            <Button type="submit" name="decision" value="needs_verification" variant="secondary" disabled={pending}>
              Necesită verificare
            </Button>
          )}
          {status !== "saved" && (
            <Button type="submit" name="decision" value="saved" variant="secondary" disabled={pending}>
              Salvează pentru mai târziu
            </Button>
          )}
          {status !== "pending_review" && (
            <Button type="submit" name="decision" value="pending_review" variant="secondary" disabled={pending}>
              Readu la „De analizat”
            </Button>
          )}
          <Button type="submit" name="decision" value="requeue" variant="secondary" disabled={pending}>
            {pending ? "Se procesează…" : "Reanalizează"}
          </Button>
        </div>
      </form>

      <div className="border-t border-line pt-5">
        {!rejecting ? (
          <Button type="button" variant="danger" onClick={() => setRejecting(true)}>
            Respinge articolul
          </Button>
        ) : (
          <form action={action} className="grid gap-4">
            <Hidden candidate={candidate} />
            <input type="hidden" name="decision" value="reject" />
            <SelectField id="reasonPreset" name="reasonPreset" label="Motiv" defaultValue="">
              <option value="">Alt motiv (scrieți mai jos)</option>
              {REJECTION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </SelectField>
            <TextField id="reason" name="reason" label="Detalii (opțional dacă ați ales un motiv)" maxLength={300} error={state.fieldErrors?.reason} />
            <p className="text-[0.8125rem] text-muted">
              Detaliile extrase și citatele sunt șterse. Se păstrează doar adresa, titlul și motivul, ca articolul să nu fie importat din nou.
            </p>
            <div className="flex gap-3">
              <Button type="submit" variant="danger" disabled={pending}>
                Confirmă respingerea
              </Button>
              <Button type="button" variant="secondary" onClick={() => setRejecting(false)}>
                Renunță
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function AssociateForm({
  candidate,
  suggestedCaseId,
  article,
}: {
  candidate: CandidateRef;
  suggestedCaseId: string | null;
  article: { url: string; title: string; publicationName: string; publishedOn: string };
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(associateCandidateAction, {});
  const err = (k: string) => state.fieldErrors?.[k];
  return (
    <form action={action} className="grid gap-4" noValidate>
      <Hidden candidate={candidate} />
      <input type="hidden" name="article.url" value={article.url} />
      <Feedback state={state} />
      <TextField
        id="caseId"
        name="caseId"
        label="Identificatorul cazului"
        hint="Îl găsiți pe pagina cazului (sau alegeți un duplicat de mai sus)."
        defaultValue={str(state, "caseId", suggestedCaseId ?? "")}
        error={err("caseId")}
        required
      />
      <TextField id="assoc-title" name="article.title" label="Titlul original" defaultValue={str(state, "article.title", article.title)} error={err("article.title")} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id="assoc-publication" name="article.publicationName" label="Publicația" defaultValue={str(state, "article.publicationName", article.publicationName)} error={err("article.publicationName")} required />
        <TextField id="assoc-date" name="article.publishedOn" label="Data publicării" type="date" defaultValue={str(state, "article.publishedOn", article.publishedOn)} error={err("article.publishedOn")} required />
      </div>
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Se adaugă…" : "Adaugă ca sursă la caz"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

export function ImportUrlForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(importUrlAction, {});
  return (
    <form action={action} className="grid gap-4" noValidate>
      <Feedback state={state} />
      <TextField
        id="url"
        name="url"
        label="Adresa articolului"
        type="url"
        inputMode="url"
        placeholder="https://…"
        hint="Articolul este descărcat (dacă robots.txt al site-ului permite), analizat automat și pus în lista de analizat. Nu se publică nimic."
        defaultValue={str(state, "url")}
        error={state.fieldErrors?.url}
        required
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Se importă și se analizează…" : "Importă articolul"}
        </Button>
      </div>
    </form>
  );
}

export function ImportBatchForm({ max }: { max: number }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(importBatchAction, {});
  return (
    <form action={action} className="grid gap-4" noValidate>
      <Feedback state={state} />
      <TextArea
        id="urls"
        name="urls"
        label="Adrese (câte una pe rând)"
        hint={`Cel mult ${max} de adrese. Articolele sunt puse în coadă și analizate treptat la următoarele sincronizări, cu pauze între cererile către același site.`}
        rows={8}
        defaultValue={str(state, "urls")}
        error={state.fieldErrors?.urls}
      />
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Se adaugă…" : "Adaugă în coadă"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Sources, settings, synchronization
// ---------------------------------------------------------------------------

export interface SourceFormValues {
  id?: string;
  name: string;
  feedUrl: string;
  homepageUrl: string;
  enabled: boolean;
  pollIntervalHours: number;
  maxItemsPerRun: number;
  notes: string;
}

export function SourceForm({ initial }: { initial: SourceFormValues }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveSourceAction, {});
  const err = (k: string) => state.fieldErrors?.[k];
  return (
    <form action={action} className="grid gap-5" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <Feedback state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField id="name" name="name" label="Publicația" defaultValue={str(state, "name", initial.name)} error={err("name")} required />
        <TextField id="homepageUrl" name="homepageUrl" label="Site (opțional)" type="url" defaultValue={str(state, "homepageUrl", initial.homepageUrl)} error={err("homepageUrl")} />
      </div>
      <TextField
        id="feedUrl"
        name="feedUrl"
        label="Adresa fluxului RSS sau Atom"
        type="url"
        hint="Verificați că publicația oferă fluxul public și că termenii site-ului permit utilizarea lui. Fluxurile nu se ghicesc."
        defaultValue={str(state, "feedUrl", initial.feedUrl)}
        error={err("feedUrl")}
        required
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          id="pollIntervalHours"
          name="pollIntervalHours"
          label="Verificare la fiecare (ore)"
          inputMode="numeric"
          defaultValue={str(state, "pollIntervalHours", String(initial.pollIntervalHours))}
          error={err("pollIntervalHours")}
        />
        <TextField
          id="maxItemsPerRun"
          name="maxItemsPerRun"
          label="Intrări citite pe verificare"
          inputMode="numeric"
          defaultValue={str(state, "maxItemsPerRun", String(initial.maxItemsPerRun))}
          error={err("maxItemsPerRun")}
        />
      </div>
      <TextArea id="notes" name="notes" label="Note (opțional)" rows={3} maxLength={2000} defaultValue={str(state, "notes", initial.notes)} error={err("notes")} />
      <label className="flex items-center gap-2 text-[0.9375rem] text-ink">
        <input type="checkbox" name="enabled" defaultChecked={state.values ? state.values.enabled === "on" : initial.enabled} className="h-4 w-4 accent-burgundy" />
        Activă (verificată la sincronizare)
      </label>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Se salvează…" : initial.id ? "Salvează sursa" : "Adaugă sursa"}
        </Button>
      </div>
    </form>
  );
}

export function DeleteSourceForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(deleteSourceAction, {});
  const [confirming, setConfirming] = useState(false);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <Feedback state={state} />
      {confirming ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[0.9375rem] text-ink-2">Articolele deja descoperite rămân în listă.</span>
          <Button type="submit" variant="danger" disabled={pending}>
            Confirmă ștergerea
          </Button>
          <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
            Renunță
          </Button>
        </div>
      ) : (
        <div>
          <Button type="button" variant="danger" onClick={() => setConfirming(true)}>
            Șterge sursa
          </Button>
        </div>
      )}
    </form>
  );
}

export function RunSyncButton({ sourceId, label = "Sincronizează acum" }: { sourceId?: string; label?: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(runSyncAction, {});
  return (
    <form action={action} className="grid gap-3">
      {sourceId && <input type="hidden" name="sourceId" value={sourceId} />}
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Sincronizare în curs…" : label}
        </Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export interface SettingsFormValues {
  scheduleEnabled: boolean;
  aiMonthlyBudgetUsd: number;
  aiMaxCallsPerRun: number;
  maxFetchesPerRun: number;
  minHostIntervalSeconds: number;
}

export function IngestionSettingsForm({ initial, aiConfigured }: { initial: SettingsFormValues; aiConfigured: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveIngestionSettingsAction, {});
  const err = (k: string) => state.fieldErrors?.[k];
  return (
    <form action={action} className="grid gap-5" noValidate>
      <Feedback state={state} />
      <label className="flex items-start gap-2 text-[0.9375rem] text-ink">
        <input
          type="checkbox"
          name="scheduleEnabled"
          defaultChecked={state.values ? state.values.scheduleEnabled === "on" : initial.scheduleEnabled}
          className="mt-1 h-4 w-4 accent-burgundy"
        />
        <span>
          Sincronizare programată activă
          <span className="block text-[0.8125rem] text-muted">
            Permite apelurile programate către /api/sync (necesită FEMICID_SYNC_SECRET și un serviciu extern de programare).
          </span>
        </span>
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          id="aiMonthlyBudgetUsd"
          name="aiMonthlyBudgetUsd"
          label="Buget lunar pentru analiza AI (USD)"
          inputMode="decimal"
          hint={
            aiConfigured
              ? "0 oprește analiza AI. Costul este estimat din prețurile de listă; factura furnizorului este cea care contează."
              : "Furnizorul AI nu este configurat pe server, deci se folosește doar analiza pe bază de reguli, fără costuri."
          }
          defaultValue={str(state, "aiMonthlyBudgetUsd", String(initial.aiMonthlyBudgetUsd))}
          error={err("aiMonthlyBudgetUsd")}
        />
        <TextField
          id="aiMaxCallsPerRun"
          name="aiMaxCallsPerRun"
          label="Apeluri AI pe rulare (maxim)"
          inputMode="numeric"
          defaultValue={str(state, "aiMaxCallsPerRun", String(initial.aiMaxCallsPerRun))}
          error={err("aiMaxCallsPerRun")}
        />
        <TextField
          id="maxFetchesPerRun"
          name="maxFetchesPerRun"
          label="Articole descărcate pe rulare (maxim)"
          inputMode="numeric"
          defaultValue={str(state, "maxFetchesPerRun", String(initial.maxFetchesPerRun))}
          error={err("maxFetchesPerRun")}
        />
        <TextField
          id="minHostIntervalSeconds"
          name="minHostIntervalSeconds"
          label="Pauză minimă între cereri către același site (secunde)"
          inputMode="numeric"
          hint="Se folosește valoarea mai mare dintre aceasta și Crawl-delay din robots.txt."
          defaultValue={str(state, "minHostIntervalSeconds", String(initial.minHostIntervalSeconds))}
          error={err("minHostIntervalSeconds")}
        />
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Se salvează…" : "Salvează setările"}
        </Button>
      </div>
    </form>
  );
}
