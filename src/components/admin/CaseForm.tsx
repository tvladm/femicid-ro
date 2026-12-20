"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createCaseAction, updateCaseAction, type ActionState } from "@/app/admin/actions";
import { approveCandidateAction } from "@/app/admin/ingestion-actions";
import { RELATIONSHIPS } from "@/lib/classification/categories";
import { CLASSIFICATION_LABELS } from "@/lib/admin/workflow";
import { CLASSIFICATION_STATUSES, MAX_VICTIMS, type ArticleFields, type CaseFields } from "@/lib/admin/validation";
import { COUNTIES_BY_NAME } from "@/lib/geography/counties";
import { Alert, Button, CONTROL, SelectField, TextField } from "./ui";

const EMPTY: CaseFields = {
  displayTitle: null,
  incidentDate: null,
  incidentDatePrecision: null,
  countyCode: null,
  locality: null,
  areaType: null,
  victimCount: 1,
  victimAges: [null],
  perpetratorRelationship: null,
  previousViolenceReported: null,
  protectionOrderIssued: null,
  previousThreatsDocumented: null,
  classificationStatus: "needs_verification",
  internalNotes: null,
};

function triValue(v: boolean | null): string {
  return v === null ? "" : String(v);
}

interface Props {
  mode: "create" | "edit";
  caseId?: string;
  version?: number;
  initial?: CaseFields;
  published?: boolean;
  allowDemoUrls?: boolean;
  /** Approving a discovered article: the draft is created from it. */
  candidate?: { id: string; version: string };
  initialArticle?: Partial<ArticleFields>;
}

/** Create or edit a case. Empty fields mean "unknown" and are stored as null. */
export function CaseForm({ mode, caseId, version, initial = EMPTY, published = false, allowDemoUrls = false, candidate, initialArticle = {} }: Props) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    candidate ? approveCandidateAction : mode === "create" ? createCaseAction : updateCaseAction,
    {},
  );
  const v = (name: string, fallback: string): string => {
    const value = state.values?.[name];
    return typeof value === "string" ? value : fallback;
  };
  const err = (name: string) => state.fieldErrors?.[name];

  const [precision, setPrecision] = useState(v("incidentDatePrecision", initial.incidentDatePrecision ?? ""));
  const [victimCount, setVictimCount] = useState(v("victimCount", initial.victimCount === null ? "" : String(initial.victimCount)));
  const count = /^\d+$/.test(victimCount) ? Math.min(Number(victimCount), MAX_VICTIMS) : 0;
  const submittedAges = state.values?.victimAge;
  const ageAt = (i: number) =>
    Array.isArray(submittedAges) ? (submittedAges[i] ?? "") : typeof submittedAges === "string" && i === 0 ? submittedAges : String(initial.victimAges[i] ?? "");

  return (
    <form action={action} className="grid gap-8" noValidate>
      {caseId && <input type="hidden" name="id" value={caseId} />}
      {version !== undefined && <input type="hidden" name="version" value={version} />}
      {candidate && (
        <>
          <input type="hidden" name="candidateId" value={candidate.id} />
          <input type="hidden" name="candidateVersion" value={candidate.version} />
        </>
      )}

      {state.error && (
        <Alert tone="error">
          {state.error}
          {state.conflictCaseId && (
            <>
              {" "}
              <Link href={`/admin/cazuri/${state.conflictCaseId}`} className="font-medium underline">
                Deschide cazul existent
              </Link>
            </>
          )}
        </Alert>
      )}
      {state.message && <Alert tone="success">{state.message}</Alert>}
      {published && (
        <Alert>Cazul este publicat: modificările salvate apar imediat pe hartă, în arhivă și în statistici, și sunt înregistrate în jurnal.</Alert>
      )}

      {mode === "create" && (
        <fieldset className="grid gap-5 border-t border-line pt-6">
          <legend className="font-serif text-[1.25rem] text-ink">Sursa principală</legend>
          <p className="-mt-2 text-[0.875rem] text-muted">
            Articolul de presă care descrie incidentul. Se păstrează doar titlul, publicația, data și linkul, niciodată conținutul.
          </p>
          <TextField
            id="article-url"
            name="article.url"
            label="Adresa articolului"
            type="url"
            inputMode="url"
            placeholder={allowDemoUrls ? "https://… sau /demonstrativ/articol/…" : "https://…"}
            defaultValue={v("article.url", initialArticle.url ?? "")}
            error={err("article.url")}
            required
          />
          <TextField
            id="article-title"
            name="article.title"
            label="Titlul original"
            hint="Exact cum a fost publicat. Dacă titlul conține detalii sensibile, completați și „Titlu afișat” mai jos."
            defaultValue={v("article.title", initialArticle.title ?? "")}
            error={err("article.title")}
            required
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField id="article-publication" name="article.publicationName" label="Publicația" defaultValue={v("article.publicationName", initialArticle.publicationName ?? "")} error={err("article.publicationName")} required />
            <TextField id="article-date" name="article.publishedOn" label="Data publicării" type="date" defaultValue={v("article.publishedOn", initialArticle.publishedOn ?? "")} error={err("article.publishedOn")} required />
          </div>
        </fieldset>
      )}

      <fieldset className="grid gap-5 border-t border-line pt-6">
        <legend className="font-serif text-[1.25rem] text-ink">Incidentul</legend>
        <TextField
          id="displayTitle"
          name="displayTitle"
          label="Titlu afișat (opțional)"
          hint="Înlocuiește public titlul original doar dacă acesta conține date de identificare, detalii grafice sau formulări senzaționaliste."
          defaultValue={v("displayTitle", initial.displayTitle ?? "")}
          error={err("displayTitle")}
        />
        <div className="grid gap-5 sm:grid-cols-[14rem_minmax(0,1fr)]">
          <SelectField id="incidentDatePrecision" name="incidentDatePrecision" label="Data incidentului" value={precision} onChange={(e) => setPrecision(e.target.value)}>
            <option value="">Necunoscută</option>
            <option value="day">Zi exactă</option>
            <option value="month">Doar luna</option>
            <option value="year">Doar anul</option>
          </SelectField>
          {precision && (
            <TextField
              key={precision}
              id="incidentDate"
              name="incidentDate"
              label={precision === "day" ? "Ziua" : precision === "month" ? "Luna (AAAA-LL)" : "Anul"}
              type={precision === "day" ? "date" : precision === "month" ? "month" : "text"}
              inputMode={precision === "year" ? "numeric" : undefined}
              placeholder={precision === "month" ? "2026-03" : precision === "year" ? "2026" : undefined}
              defaultValue={v("incidentDate", initial.incidentDatePrecision === precision ? (initial.incidentDate ?? "") : "")}
              error={err("incidentDate")}
            />
          )}
        </div>
        <p className="-mt-2 text-[0.8125rem] text-muted">Data publicării articolului nu se folosește niciodată în locul datei incidentului.</p>

        <div className="grid gap-5 sm:grid-cols-3">
          <SelectField id="countyCode" name="countyCode" label="Județ" defaultValue={v("countyCode", initial.countyCode ?? "")}>
            <option value="">Necunoscut</option>
            {COUNTIES_BY_NAME.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <TextField id="locality" name="locality" label="Localitate" hint="Fără adrese." defaultValue={v("locality", initial.locality ?? "")} error={err("locality")} />
          <SelectField id="areaType" name="areaType" label="Mediu" defaultValue={v("areaType", initial.areaType ?? "")}>
            <option value="">Necunoscut</option>
            <option value="urban">Urban</option>
            <option value="rural">Rural</option>
          </SelectField>
        </div>
      </fieldset>

      <fieldset className="grid gap-5 border-t border-line pt-6">
        <legend className="font-serif text-[1.25rem] text-ink">Victime și context</legend>
        <div className="grid gap-5 sm:grid-cols-[14rem_minmax(0,1fr)]">
          <TextField
            id="victimCount"
            name="victimCount"
            label="Număr de victime"
            hint="Gol dacă nu se cunoaște."
            inputMode="numeric"
            value={victimCount}
            onChange={(e) => setVictimCount(e.target.value.replace(/\D/g, "").slice(0, 2))}
            error={err("victimCount")}
          />
          {count > 0 && (
            <div className="min-w-0">
              <p className="text-[0.875rem] font-medium text-ink">Vârsta fiecărei victime</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {Array.from({ length: count }, (_, i) => (
                  <input
                    key={i}
                    name="victimAge"
                    aria-label={`Vârsta victimei ${i + 1}`}
                    inputMode="numeric"
                    placeholder="?"
                    defaultValue={ageAt(i)}
                    className={`${CONTROL} h-10 w-20`}
                  />
                ))}
              </div>
              <p className="mt-1.5 text-[0.8125rem] text-muted">
                {err("victimAges") ?? "Gol dacă nu se cunoaște. Vârsta exactă nu este publicată: pe site apar doar grupe de vârstă."}
              </p>
            </div>
          )}
        </div>
        <SelectField id="perpetratorRelationship" name="perpetratorRelationship" label="Relația autorului cu victima" defaultValue={v("perpetratorRelationship", initial.perpetratorRelationship ?? "")} className="sm:max-w-[24rem]">
          <option value="">Necunoscută</option>
          {RELATIONSHIPS.filter((r) => r.key !== "unknown").map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </SelectField>
        <div className="grid gap-5 sm:grid-cols-3">
          {(
            [
              ["previousViolenceReported", "Violență anterioară raportată", initial.previousViolenceReported],
              ["protectionOrderIssued", "Ordin de protecție emis", initial.protectionOrderIssued],
              ["previousThreatsDocumented", "Amenințări anterioare documentate", initial.previousThreatsDocumented],
            ] as const
          ).map(([name, label, value]) => (
            <SelectField key={name} id={name} name={name} label={label} defaultValue={v(name, triValue(value))}>
              <option value="">Necunoscut</option>
              <option value="true">Da, conform surselor</option>
              <option value="false">Nu, conform surselor</option>
            </SelectField>
          ))}
        </div>
        <p className="-mt-2 text-[0.8125rem] text-muted">Alegeți „Nu” doar dacă sursele o afirmă explicit. Lipsa informației înseamnă „Necunoscut”.</p>
      </fieldset>

      <fieldset className="grid gap-5 border-t border-line pt-6">
        <legend className="font-serif text-[1.25rem] text-ink">Clasificare</legend>
        <SelectField
          id="classificationStatus"
          name="classificationStatus"
          label="Statut metodologic"
          hint="Doar cazurile care îndeplinesc criteriile publicate pot fi publicate (vezi /despre#metodologie)."
          defaultValue={v("classificationStatus", initial.classificationStatus)}
          className="sm:max-w-[24rem]"
        >
          {CLASSIFICATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {CLASSIFICATION_LABELS[s]}
            </option>
          ))}
        </SelectField>
        {err("classificationStatus") && <p className="-mt-3 text-[0.8125rem] text-burgundy">{err("classificationStatus")}</p>}
        <div>
          <label htmlFor="internalNotes" className="block text-[0.875rem] font-medium text-ink">
            Note interne
          </label>
          <textarea
            id="internalNotes"
            name="internalNotes"
            rows={4}
            maxLength={5000}
            defaultValue={v("internalNotes", initial.internalNotes ?? "")}
            aria-describedby="internalNotes-desc"
            className={`${CONTROL} mt-1.5 py-2 leading-relaxed`}
          />
          <p id="internalNotes-desc" className="mt-1.5 text-[0.8125rem] text-muted">
            {err("internalNotes") ?? "Vizibile doar administratorilor. Nu notați date personale inutile."}
          </p>
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-6">
        <Button type="submit" disabled={pending}>
          {pending ? "Se salvează…" : candidate ? "Creează ciorna din articol" : mode === "create" ? "Creează ciorna" : "Salvează modificările"}
        </Button>
        {mode === "create" && <span className="text-[0.875rem] text-muted">Cazul este creat ca ciornă și nu apare pe site până la publicare.</span>}
      </div>
    </form>
  );
}
