"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { ActionState } from "@/app/admin/actions";
import {
  associateCandidateAction,
  cancelBackfillAction,
  candidateDecisionAction,
  checkDuplicatesAction,
  createBackfillAction,
  deleteSourceAction,
  detectSourceAction,
  enableSourcesAction,
  importBatchAction,
  importCatalogueAction,
  importUrlAction,
  incidentDecisionAction,
  requeueAllForAiAction,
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
      <label htmlFor={id} className="block text-[0.9375rem] font-medium text-ink">
        {label}
      </label>
      <textarea
        id={id}
        aria-describedby={hint || error ? `${id}-desc` : undefined}
        aria-invalid={error ? true : undefined}
        className={`${CONTROL} mt-1.5 py-2.5 leading-relaxed`}
        {...props}
      />
      {(hint || error) && (
        <p id={`${id}-desc`} className={`mt-1.5 text-[0.875rem] ${error ? "text-accent" : "text-muted"}`}>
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
            <p className="text-[0.875rem] text-muted">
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
        hint="Articolul este descărcat (dacă robots.txt al site-ului permite) și analizat pe loc."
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
      <label className="flex items-start gap-2 text-[0.9375rem] text-ink">
        <input type="checkbox" name="listed" defaultChecked={state.values?.listed === "on"} className="mt-1 h-4 w-4 accent-accent" />
        <span>
          Sunt cazuri de pe lista Stop Femicidelor
          <span className="block text-[0.875rem] text-muted">
            Ajung pe site chiar dacă au fost respinse sau retrase. AI-ul completează doar datele și caută duplicate.
          </span>
        </span>
      </label>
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
  kind: "rss" | "sitemap" | "listing" | "gdelt";
  feedUrl: string;
  homepageUrl: string;
  searchQuery: string;
  linkPattern: string;
  scope: string;
  countyCode: string;
  enabled: boolean;
  monitor: boolean;
  termsCheckedAt: string | null;
  pollIntervalHours: number;
  maxItemsPerRun: number;
  notes: string;
}

const KIND_HELP: Record<SourceFormValues["kind"], { label: string; hint: string }> = {
  rss: { label: "Adresa fluxului RSS sau Atom", hint: "Fluxul public al publicației (de obicei conține ultimele 20–100 de articole)." },
  sitemap: {
    label: "Adresa fișierului sitemap",
    hint: "Sitemap sau index de sitemap-uri (de obicei declarat în robots.txt). Permite și căutarea în arhivă.",
  },
  listing: {
    label: "Adresa paginii de listă",
    hint: "O secțiune (de exemplu „Eveniment”) sau o pagină de rezultate. Folosiți {page} pentru numărul paginii, de exemplu https://site.ro/eveniment/page/{page}.",
  },
  gdelt: { label: "", hint: "" },
};

export function SourceForm({ initial, counties }: { initial: SourceFormValues; counties: { code: string; name: string }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveSourceAction, {});
  const [kind, setKind] = useState<SourceFormValues["kind"]>(initial.kind);
  const err = (k: string) => state.fieldErrors?.[k];
  const checked = (key: string, fallback: boolean) => (state.values ? state.values[key] === "on" : fallback);
  return (
    <form action={action} className="grid gap-5" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <input type="hidden" name="termsAlreadyChecked" value={initial.termsCheckedAt ? "true" : "false"} />
      <Feedback state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField id="name" name="name" label="Numele sursei" defaultValue={str(state, "name", initial.name)} error={err("name")} required />
        <SelectField id="kind" name="kind" label="Metoda de descoperire" value={kind} onChange={(e) => setKind(e.target.value as SourceFormValues["kind"])}>
          <option value="rss">Flux RSS / Atom</option>
          <option value="sitemap">Sitemap XML</option>
          <option value="listing">Pagină de listă (HTML)</option>
          <option value="gdelt">Căutare GDELT</option>
        </SelectField>
      </div>
      {kind === "gdelt" ? (
        <TextField
          id="searchQuery"
          name="searchQuery"
          label="Interogare GDELT"
          hint="Sintaxa GDELT DOC 2.0, de exemplu sourcecountry:romania theme:KILL. Titlurile găsite trec apoi prin filtrul de subiect."
          defaultValue={str(state, "searchQuery", initial.searchQuery)}
          error={err("searchQuery")}
        />
      ) : (
        <TextField
          id="feedUrl"
          name="feedUrl"
          label={KIND_HELP[kind].label}
          type="url"
          hint={KIND_HELP[kind].hint}
          defaultValue={str(state, "feedUrl", initial.feedUrl)}
          error={err("feedUrl")}
          required
        />
      )}
      {(kind === "listing" || kind === "sitemap") && (
        <TextField
          id="linkPattern"
          name="linkPattern"
          label="Doar adresele care conțin (expresie regulată, opțional)"
          hint={"De exemplu /stiri/ sau -\\d+\\.html$. Fără ea se iau adresele cu titlu descriptiv."}
          defaultValue={str(state, "linkPattern", initial.linkPattern)}
          error={err("linkPattern")}
        />
      )}
      <div className="grid gap-5 sm:grid-cols-3">
        <TextField id="homepageUrl" name="homepageUrl" label="Site (opțional)" type="url" defaultValue={str(state, "homepageUrl", initial.homepageUrl)} error={err("homepageUrl")} />
        <SelectField id="scope" name="scope" label="Tipul sursei" defaultValue={str(state, "scope", initial.scope)}>
          <option value="">Nespecificat</option>
          <option value="national">Presă națională</option>
          <option value="regional">Presă regională</option>
          <option value="official">Sursă oficială</option>
          <option value="search">Căutare în presa online</option>
        </SelectField>
        <SelectField id="countyCode" name="countyCode" label="Județ (presa regională)" defaultValue={str(state, "countyCode", initial.countyCode)}>
          <option value="">—</option>
          {counties.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </SelectField>
      </div>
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
      <fieldset className="grid gap-3">
        <legend className="sr-only">Stare</legend>
        <label className="flex items-center gap-2 text-[0.9375rem] text-ink">
          <input type="checkbox" name="enabled" defaultChecked={checked("enabled", initial.enabled)} className="h-4 w-4 accent-accent" />
          Activă
        </label>
        <label className="flex items-start gap-2 text-[0.9375rem] text-ink">
          <input type="checkbox" name="monitor" defaultChecked={checked("monitor", initial.monitor)} className="mt-1 h-4 w-4 accent-accent" />
          <span>
            Verificată la fiecare sincronizare
            <span className="block text-[0.875rem] text-muted">Debifați pentru o sursă folosită doar la căutarea în arhivă.</span>
          </span>
        </label>
        {initial.termsCheckedAt ? (
          <p className="text-[0.875rem] text-muted">Condițiile de utilizare au fost confirmate pe {initial.termsCheckedAt}.</p>
        ) : (
          <label className="flex items-start gap-2 text-[0.9375rem] text-ink">
            <input type="checkbox" name="termsChecked" defaultChecked={checked("termsChecked", false)} className="mt-1 h-4 w-4 accent-accent" aria-describedby="termsChecked-desc" />
            <span>
              Am verificat condițiile de utilizare ale publicației
              <span id="termsChecked-desc" className={`block text-[0.875rem] ${err("termsChecked") ? "text-accent" : "text-muted"}`}>
                {err("termsChecked") ??
                  "Necesar pentru activare. Platforma respectă automat robots.txt, dar nu poate citi termenii juridici ai fiecărui site."}
              </span>
            </span>
          </label>
        )}
      </fieldset>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Se salvează…" : initial.id ? "Salvează sursa" : "Adaugă sursa"}
        </Button>
      </div>
    </form>
  );
}

export function DetectSourceForm({ counties }: { counties: { code: string; name: string }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(detectSourceAction, {});
  const err = (k: string) => state.fieldErrors?.[k];
  return (
    <form action={action} className="grid gap-5" noValidate>
      <Feedback state={state} />
      <TextField
        id="siteUrl"
        name="siteUrl"
        label="Adresa site-ului"
        type="url"
        placeholder="https://www.exemplu.ro/"
        hint="Se caută automat fluxurile RSS și fișierele sitemap, respectând robots.txt. Sursele sunt create inactive."
        defaultValue={str(state, "siteUrl")}
        error={err("siteUrl")}
        required
      />
      <div className="grid gap-5 sm:grid-cols-3">
        <TextField id="detectName" name="name" label="Nume (opțional)" defaultValue={str(state, "name")} />
        <SelectField id="detectScope" name="scope" label="Tipul sursei" defaultValue={str(state, "scope", "national")}>
          <option value="national">Presă națională</option>
          <option value="regional">Presă regională</option>
          <option value="official">Sursă oficială</option>
        </SelectField>
        <SelectField id="detectCounty" name="countyCode" label="Județ (presa regională)" defaultValue={str(state, "countyCode")}>
          <option value="">—</option>
          {counties.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </SelectField>
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Se detectează…" : "Detectează și adaugă"}
        </Button>
      </div>
    </form>
  );
}

export function CatalogueImportForm({ remaining }: { remaining: number }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(importCatalogueAction, {});
  return (
    <form action={action} className="grid gap-3">
      <Feedback state={state} />
      <div>
        <Button type="submit" disabled={pending || remaining === 0}>
          {pending ? "Se detectează (până la un minut)…" : remaining === 0 ? "Toate sursele din catalog au fost importate" : `Detectează și importă (${remaining} rămase)`}
        </Button>
      </div>
    </form>
  );
}

export function EnableSourcesForm({ disabled, disabledNational }: { disabled: number; disabledNational: number }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(enableSourcesAction, {});
  if (disabled === 0 && !state.message) return null;
  return (
    <form action={action} className="grid gap-3">
      <Feedback state={state} />
      {disabled > 0 && (
        <>
          <label className="flex items-start gap-2 text-[0.9375rem] text-ink">
            <input type="checkbox" name="termsChecked" className="mt-1 h-4 w-4 accent-accent" />
            <span>
              Am verificat condițiile de utilizare ale acestor publicații și permit citirea automată a titlurilor și a articolelor publice.
              <span className="block text-[0.875rem] text-muted">robots.txt este respectat automat la fiecare cerere.</span>
            </span>
          </label>
          <div className="flex flex-wrap gap-3">
            {disabledNational > 0 && (
              <Button type="submit" name="scope" value="national" disabled={pending}>
                {pending ? "Se activează…" : `Activează doar presa națională (${disabledNational})`}
              </Button>
            )}
            <Button type="submit" name="scope" value="all" variant={disabledNational > 0 ? "secondary" : undefined} disabled={pending}>
              {pending ? "Se activează…" : `Activează toate sursele inactive (${disabled})`}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

export function BackfillForm({
  today,
  eligible,
  total,
  coverageStart,
}: {
  today: string;
  /** Sources not yet searched to the end. */
  eligible: number;
  /** Every source a repeated search would cover. */
  total: number;
  coverageStart: string | null;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createBackfillAction, {});
  const [repeat, setRepeat] = useState(false);
  const count = repeat ? total : eligible;
  const err = (k: string) => state.fieldErrors?.[k];
  return (
    <form action={action} className="grid gap-5" noValidate>
      <Feedback state={state} />
      <div className="grid gap-5 sm:grid-cols-3">
        <TextField
          id="fromDate"
          name="fromDate"
          type="date"
          label="De la"
          min={coverageStart ?? "2000-01-01"}
          max={today}
          defaultValue={str(state, "fromDate", coverageStart ?? "2015-01-01")}
          error={err("fromDate")}
        />
        <TextField id="toDate" name="toDate" type="date" label="Până la" min="2000-01-01" max={today} defaultValue={str(state, "toDate", today)} error={err("toDate")} />
        <TextField
          id="maxSteps"
          name="maxSteps"
          label="Pași maximi pe sursă"
          inputMode="numeric"
          hint="Un pas = un fișier sitemap, o pagină de listă sau o zi de căutare."
          defaultValue={str(state, "maxSteps", "2000")}
          error={err("maxSteps")}
        />
      </div>
      <label className="flex items-start gap-2.5 text-[0.9375rem] text-ink">
        <input
          type="checkbox"
          name="repeat"
          checked={repeat}
          onChange={(e) => setRepeat(e.target.checked)}
          className="mt-1 h-4 w-4 accent-accent"
          aria-describedby="repeat-desc"
        />
        <span>
          Caută din nou și în arhivele deja parcurse
          <span id="repeat-desc" className="block text-[0.875rem] text-muted">
            Util după ce ați trecut filtrul articolelor descoperite pe „Larg” (Sincronizare): arhivele sunt citite din nou de la
            început, iar articolele deja cunoscute nu sunt adăugate a doua oară. Durează câteva zile.
          </span>
        </span>
      </label>
      <div>
        <Button type="submit" disabled={pending || count === 0}>
          {pending ? "Se pornește…" : `Pornește căutarea în arhivă (surse: ${count})`}
        </Button>
        <p className="mt-2 text-[0.875rem] text-muted">
          {repeat
            ? "Sunt numărate toate sursele active cu sitemap, pagini de listă sau GDELT fără o căutare în desfășurare."
            : "Sunt numărate doar sursele active cu sitemap, pagini de listă sau GDELT a căror arhivă nu a fost încă parcursă integral."}
        </p>
      </div>
    </form>
  );
}

export function CancelBackfillButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(cancelBackfillAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      {state.error && <span className="mr-2 text-[0.875rem] text-accent">{state.error}</span>}
      <button type="submit" disabled={pending} className="text-[0.875rem] font-medium text-accent underline-offset-4 hover:underline disabled:opacity-60">
        Oprește
      </button>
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

export function RequeueForAiButton({ count }: { count: number }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(requeueAllForAiAction, {});
  return (
    <form action={action} className="grid gap-3">
      <div>
        <Button type="submit" variant="secondary" disabled={pending || count === 0}>
          {pending ? "Se trimit…" : `Trimite la analiza AI (${count.toLocaleString("ro-RO")})`}
        </Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function CheckDuplicatesButton() {
  const [state, action, pending] = useActionState<ActionState, FormData>(checkDuplicatesAction, {});
  return (
    <form action={action} className="grid gap-3">
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Se caută duplicate… (până la 4 minute)" : "Caută duplicate cu AI"}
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
  discoveryFilter: "strict" | "broad";
  maxBackfillStepsPerRun: number;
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
          className="mt-1 h-4 w-4 accent-accent"
        />
        <span>
          Sincronizare programată activă
          <span className="block text-[0.875rem] text-muted">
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
              ? "0 oprește analiza AI. Când bugetul lunar se termină, analiza se oprește, iar articolele așteaptă în coadă până luna viitoare sau până măriți bugetul. Costul este estimat din prețurile de listă; factura furnizorului este cea care contează."
              : "Furnizorul AI nu este configurat pe server, deci se folosește doar analiza pe bază de reguli, fără costuri."
          }
          defaultValue={str(state, "aiMonthlyBudgetUsd", String(initial.aiMonthlyBudgetUsd))}
          error={err("aiMonthlyBudgetUsd")}
        />
        <TextField
          id="aiMaxCallsPerRun"
          name="aiMaxCallsPerRun"
          label="Apeluri AI pe rulare (maxim)"
          hint="Limitează cât de repede se cheltuie bugetul. Articolele peste limită așteaptă rularea următoare, ca să fie analizate tot de AI."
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
        <TextField
          id="maxBackfillStepsPerRun"
          name="maxBackfillStepsPerRun"
          label="Pași de arhivă istorică pe rulare (maxim)"
          inputMode="numeric"
          hint="Fiecare pas citește o pagină de listă, un fișier sitemap sau un interval de căutare. 0 oprește completarea istorică."
          defaultValue={str(state, "maxBackfillStepsPerRun", String(initial.maxBackfillStepsPerRun))}
          error={err("maxBackfillStepsPerRun")}
        />
        <SelectField
          id="discoveryFilter"
          name="discoveryFilter"
          label="Filtrul articolelor descoperite"
          hint="Strict: titlul arată că a fost ucisă o femeie sau o fată (o numește sau o spune gramatical: „ucisă”, „a ucis-o”, „mamă și fiică ucise”); articolele din coadă care nu trec filtrul sunt scoase. Larg: orice omor, în afară de cele în care titlul numește doar o victimă bărbat (mult mai multe articole ajung la analiza AI, deci costă mai mult)."
          defaultValue={str(state, "discoveryFilter", initial.discoveryFilter)}
        >
          <option value="strict">Strict</option>
          <option value="broad">Larg</option>
        </SelectField>
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Se salvează…" : "Salvează setările"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Incident decisions (an article with the articles grouped with it)
// ---------------------------------------------------------------------------

export interface IncidentDecisionProps {
  candidateId: string;
  token: string;
  articleCount: number;
  canApprove: boolean;
  requiresSecondEditor: boolean;
  suggestedCase: { id: string; title: string } | null;
}

export function IncidentDecision({ candidateId, token, articleCount, canApprove, requiresSecondEditor, suggestedCase }: IncidentDecisionProps) {
  const [state, action, pending] = useActionState<ActionState, FormData>(incidentDecisionAction, {});
  const [rejecting, setRejecting] = useState(false);
  const hidden = (
    <>
      <input type="hidden" name="candidateId" value={candidateId} />
      <input type="hidden" name="incidentToken" value={token} />
    </>
  );
  const plural = articleCount > 1;
  return (
    <div className="grid gap-5">
      <Feedback state={state} />
      <form action={action} className="grid gap-4">
        {hidden}
        <div className="flex flex-wrap gap-3">
          {suggestedCase ? (
            <>
              <input type="hidden" name="caseId" value={suggestedCase.id} />
              <Button type="submit" name="decision" value="associate" disabled={pending}>
                {pending ? "Se salvează…" : plural ? "Adaugă articolele la cazul existent" : "Adaugă la cazul existent"}
              </Button>
              <Button type="submit" name="decision" value="publish" variant="secondary" disabled={pending || !canApprove}>
                {requiresSecondEditor ? "Este alt incident: trimite la verificare" : "Este alt incident: aprobă și publică"}
              </Button>
            </>
          ) : (
            <Button type="submit" name="decision" value="publish" disabled={pending || !canApprove}>
              {pending ? "Se salvează…" : requiresSecondEditor ? "Aprobă și trimite la verificare" : "Aprobă și publică"}
            </Button>
          )}
          <Button type="submit" name="decision" value="draft" variant="secondary" disabled={pending || !canApprove}>
            Creează ciornă pentru editare
          </Button>
        </div>
        <p className="text-[0.875rem] leading-relaxed text-muted">
          {requiresSecondEditor
            ? "Aprobarea confirmă că incidentul îndeplinește criteriile publicate; cazul va fi publicat după confirmarea unui al doilea administrator."
            : "Aprobarea confirmă că incidentul îndeplinește criteriile publicate: cazul apare imediat pe site, cu titlul original al articolului principal."}{" "}
          Câmpurile pentru care articolele nu spun nimic sau se contrazic rămân necompletate.
        </p>
      </form>
      <div className="border-t border-line pt-5">
        {!rejecting ? (
          <Button type="button" variant="danger" onClick={() => setRejecting(true)}>
            {plural ? `Respinge toate cele ${articleCount} articole` : "Respinge"}
          </Button>
        ) : (
          <form action={action} className="grid gap-4">
            {hidden}
            <input type="hidden" name="decision" value="reject" />
            <SelectField id="incidentReasonPreset" name="reasonPreset" label="Motiv" defaultValue={REJECTION_REASONS[0]}>
              {REJECTION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value="">Alt motiv (scrieți mai jos)</option>
            </SelectField>
            <TextField id="incidentReason" name="reason" label="Detalii (opțional dacă ați ales un motiv)" maxLength={300} error={state.fieldErrors?.reason} />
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

export function DetachButton({ candidateId, memberId, token }: { candidateId: string; memberId: string; token: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(incidentDecisionAction, {});
  return (
    <form action={action} className="inline">
      <input type="hidden" name="candidateId" value={candidateId} />
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="incidentToken" value={token} />
      <input type="hidden" name="decision" value="detach" />
      {state.error && <span className="mr-2 text-[0.875rem] text-accent">{state.error}</span>}
      <button type="submit" disabled={pending} className="text-[0.875rem] font-medium text-accent underline-offset-4 hover:underline disabled:opacity-60">
        Alt incident: scoate din grup
      </button>
    </form>
  );
}
