import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaseForm } from "@/components/admin/CaseForm";
import { FlashMessage } from "@/components/admin/FlashMessage";
import { CandidateStatusBadge, DuplicateBadge } from "@/components/admin/ingestion/CandidateTable";
import { AssociateForm, CandidateDecisions, DetachButton, IncidentDecision } from "@/components/admin/ingestion/forms";
import { AdminPage, Alert, Section, TextLink } from "@/components/admin/ui";
import { requireIndependentApproval } from "@/lib/admin/cases";
import { requireAdmin } from "@/lib/auth/session";
import { getRelationship } from "@/lib/classification/categories";
import { isDemoMode } from "@/lib/config/site";
import { formatPartialDate, formatRomanianDate, formatRomanianDateTime } from "@/lib/formatting/dates";
import { headlineOf } from "@/lib/formatting/headline";
import { COUNTIES } from "@/lib/geography/counties";
import { EVIDENCE_FIELDS, type EvidenceField, type Extraction } from "@/lib/ingestion/extraction";
import {
  AI_CLASSIFICATION_LABELS,
  articleFieldsFromCandidate,
  caseFieldsFromExtraction,
  EVIDENCE_FIELD_LABELS,
  FETCH_STATUS_LABELS,
  INCIDENT_TYPE_LABELS,
  ORIGIN_LABELS,
  REPORT_TYPE_LABELS,
} from "@/lib/ingestion/labels";
import { INCIDENT_WARNING_LABELS, MERGE_FIELD_LABELS, type MergedIncident } from "@/lib/ingestion/incident";
import { getIncident } from "@/lib/ingestion/incident-review";
import { getCandidate } from "@/lib/ingestion/queries";
import { REVIEWABLE } from "@/lib/ingestion/review";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Articol descoperit" };

const MESSAGES: Record<string, string> = {
  importat: "Articolul a fost importat și analizat. Verificați analiza și luați o decizie.",
  "in-coada": "Articolul a fost adăugat în coadă și va fi analizat la următoarea sincronizare (o altă sincronizare era în desfășurare).",
  existent: "Acest articol era deja în listă.",
};

/** Messages after a decision on the previous incident (the editor lands on the next article). */
const DECISION_MESSAGES: Record<string, string> = {
  publicat: "Cazul a fost publicat.",
  "in-verificare": "Cazul a fost creat și așteaptă confirmarea unui al doilea administrator.",
  adaugat: "Articolele au fost adăugate la cazul existent.",
  respins: "Articolele au fost respinse.",
};

function ProposedCase({ merged }: { merged: MergedIncident }) {
  const f = merged.fields;
  const rel = f.perpetratorRelationship ? getRelationship(f.perpetratorRelationship).label : null;
  const rows: [string, string | null][] = [
    ["Data incidentului", f.incidentDate && f.incidentDatePrecision ? formatPartialDate({ value: f.incidentDate, precision: f.incidentDatePrecision }) : null],
    ["Județul", f.countyCode ? (COUNTY_NAME.get(f.countyCode) ?? f.countyCode) : null],
    ["Localitatea", f.locality],
    ["Mediul", f.areaType],
    ["Victime", f.victimCount === null ? null : `${f.victimCount}${f.victimAges.some((a) => a !== null) ? ` (vârsta: ${f.victimAges.map((a) => (a === null ? "?" : a)).join(", ")})` : ""}`],
    ["Relația cu autorul", rel],
    ["Violență anterioară", f.previousViolenceReported === null ? null : tri(f.previousViolenceReported)],
    ["Ordin de protecție", f.protectionOrderIssued === null ? null : tri(f.protectionOrderIssued)],
    ["Amenințări anterioare", f.previousThreatsDocumented === null ? null : tri(f.previousThreatsDocumented)],
  ];
  return (
    <dl className="divide-y divide-line border-y border-line">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-1 py-2 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-[0.9375rem] text-muted">{label}</dt>
          <dd className={`text-[0.9375rem] ${value ? "text-ink" : "text-muted"}`}>{value ?? "necunoscut"}</dd>
        </div>
      ))}
    </dl>
  );
}

const COUNTY_NAME = new Map(COUNTIES.map((c) => [c.code as string, c.name]));
const tri = (v: boolean | null) => (v === null ? "necunoscut" : v ? "da" : "nu, conform articolului");

function fieldValue(e: Extraction, field: EvidenceField): string {
  switch (field) {
    case "classification":
      return AI_CLASSIFICATION_LABELS[e.classification];
    case "incident_type":
      return INCIDENT_TYPE_LABELS[e.incident_type];
    case "report_type":
      return REPORT_TYPE_LABELS[e.report_type] + (e.multiple_incidents ? " · mai multe incidente" : "");
    case "incident_date":
      return e.incident_date && e.incident_date_precision ? formatPartialDate({ value: e.incident_date, precision: e.incident_date_precision }) : "necunoscută";
    case "county":
      return e.county ? (COUNTY_NAME.get(e.county) ?? e.county) : "necunoscut";
    case "locality":
      return e.locality ?? "necunoscută";
    case "area_type":
      return e.area_type === "urban" ? "urban" : e.area_type === "rural" ? "rural" : "necunoscut";
    case "victim_count":
      return e.victim_count === null ? "necunoscut" : String(e.victim_count);
    case "victim_age": {
      const ages = e.victims.map((v) => v.age);
      return ages.some((a) => a !== null) ? ages.map((a) => (a === null ? "?" : `${a} ani`)).join(", ") : "necunoscută";
    }
    case "perpetrator_relationship":
      return e.perpetrator_relationship ? getRelationship(e.perpetrator_relationship).label : "necunoscută";
    case "previous_domestic_violence":
      return tri(e.previous_domestic_violence);
    case "previous_protection_order":
      return tri(e.previous_protection_order);
    case "previous_threats":
      return tri(e.previous_threats);
  }
}

export default async function CandidatePage({ params, searchParams }: PageProps<"/admin/candidati/[id]">) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [c, incident] = await Promise.all([getCandidate(id), getIncident(id)]);
  if (!c) notFound();
  const decisionMessage = typeof sp.mesaj === "string" ? DECISION_MESSAGES[sp.mesaj] : undefined;
  const decidedCase = typeof sp.caz === "string" && /^[0-9a-f-]{36}$/i.test(sp.caz) ? sp.caz : null;
  const e = c.extraction;
  const reviewable = (REVIEWABLE as readonly string[]).includes(c.status);
  const message = typeof sp.mesaj === "string" ? MESSAGES[sp.mesaj] : undefined;
  const ref = { id: c.id, version: c.version };
  const article = articleFieldsFromCandidate(c);
  const suggestedCase = c.duplicates.find((d) => d.kind === "case")?.id ?? null;

  return (
    <AdminPage narrow>
      <TextLink href="/admin/candidati">← Articole descoperite</TextLink>
      <header className="mt-3 border-b border-line pb-5">
        <div className="flex flex-wrap items-center gap-3">
          <CandidateStatusBadge status={c.status} />
          {c.duplicateLevel && <DuplicateBadge level={c.duplicateLevel} />}
          <span className="text-[0.875rem] text-muted">{ORIGIN_LABELS[c.origin]}</span>
        </div>
        <h1 className="mt-4 font-display text-[1.75rem] leading-[1.25] text-ink sm:text-[2.125rem]">{headlineOf(c)}</h1>
        <p className="mt-2 text-[0.9375rem] text-ink-2">
          {c.publicationName ?? "Publicație necunoscută"}
          {c.publishedOn && <> · publicat {formatRomanianDate(c.publishedOn)}</>}
          {c.sourceName && c.sourceName !== c.publicationName && <> · din fluxul {c.sourceName}</>}
        </p>
        <p className="mt-1 text-[0.9375rem] break-all">
          <a href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent underline-offset-4 hover:underline">
            {c.url}
          </a>
        </p>
        <p className="mt-1 text-[0.875rem] text-muted">Descoperit {formatRomanianDateTime(c.discoveredAt)}</p>
      </header>

      <div className="mt-5 grid gap-4">
        {message && <FlashMessage message={message} />}
        {decisionMessage && (
          <Alert tone="success">
            {decisionMessage}{" "}
            {decidedCase && (
              <Link href={`/admin/cazuri/${decidedCase}`} className="font-medium underline">
                Deschide cazul
              </Link>
            )}{" "}
            Urmează articolul de mai jos.
          </Alert>
        )}
        {c.status === "queued" && (
          <Alert>
            Articolul așteaptă să fie descărcat și analizat
            {c.nextAttemptAt ? ` (următoarea încercare: ${formatRomanianDateTime(c.nextAttemptAt)})` : ""}.
            {c.lastError && ` Ultima eroare: ${c.lastError}`}
          </Alert>
        )}
        {c.status === "failed" && <Alert tone="error">Procesarea a eșuat după {c.attempts} încercări. {c.lastError}</Alert>}
        {c.status === "approved" && c.caseId && (
          <Alert tone="success">
            Din acest articol a fost creat un caz.{" "}
            <Link href={`/admin/cazuri/${c.caseId}`} className="font-medium underline">
              Deschide cazul
            </Link>
          </Alert>
        )}
        {c.status === "associated" && c.caseId && (
          <Alert tone="success">
            Articolul a fost adăugat ca sursă la un caz existent.{" "}
            <Link href={`/admin/cazuri/${c.caseId}`} className="font-medium underline">
              Deschide cazul
            </Link>
          </Alert>
        )}
        {c.status === "rejected" && <Alert>Respins: {c.rejectionReason}</Alert>}
        {c.reviewedAt && (
          <p className="text-[0.875rem] text-muted">
            Ultima decizie: {c.decidedByAi ? "analiza AI (automat)" : (c.reviewerName ?? "administrator")}, {formatRomanianDateTime(c.reviewedAt)}.
          </p>
        )}
      </div>

      {incident && (
        <Section
          title={incident.members.length > 1 ? `Incident · ${incident.members.length} articole` : "Incident"}
          id="incident"
          description={
            incident.members.length > 1
              ? "Articole grupate automat pentru că par să descrie același incident (același județ, date compatibile, fără informații contradictorii). Verificați că este așa."
              : "Cazul propus din analiza automată. Verificați informațiile în articolul original înainte de a decide."
          }
        >
          {incident.members.length > 1 && (
            <ul className="mb-5 divide-y divide-line border-y border-line">
              {incident.members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <span className="min-w-0">
                    {m.id === c.id ? (
                      <span className="text-[0.9375rem] text-ink">{headlineOf(m)}</span>
                    ) : (
                      <Link href={`/admin/candidati/${m.id}`} className="text-[0.9375rem] text-ink underline-offset-4 hover:underline">
                        {headlineOf(m)}
                      </Link>
                    )}
                    <span className="block text-[0.875rem] text-muted">
                      {m.publicationName ?? "Publicație necunoscută"}
                      {m.publishedOn ? ` · ${formatRomanianDate(m.publishedOn)}` : " · fără dată de publicare (rămâne în listă)"}
                      {m.id === incident.merged.primaryId && " · sursa principală"}
                    </span>
                  </span>
                  <DetachButton candidateId={c.id} memberId={m.id} token={incident.token} />
                </li>
              ))}
            </ul>
          )}
          <ProposedCase merged={incident.merged} />
          {incident.merged.conflicts.length > 0 && (
            <div className="mt-4">
              <Alert>
                <span className="font-medium">Informații contradictorii (lăsate necompletate):</span>
                <ul className="mt-1 list-disc pl-5">
                  {incident.merged.conflicts.map((x, i) => (
                    <li key={i}>
                      {MERGE_FIELD_LABELS[x.field]}: {x.values.join(" / ")}
                    </li>
                  ))}
                </ul>
              </Alert>
            </div>
          )}
          {incident.merged.warnings.length > 0 && (
            <ul className="mt-4 list-disc space-y-1 pl-5 text-[0.9375rem] text-accent">
              {incident.merged.warnings.map((w) => (
                <li key={w}>{INCIDENT_WARNING_LABELS[w]}</li>
              ))}
            </ul>
          )}
          {incident.suggestedCase && (
            <div className="mt-4">
              <Alert>
                Pare să fie un incident deja înregistrat:{" "}
                <Link href={`/admin/cazuri/${incident.suggestedCase.id}`} className="font-medium underline">
                  {incident.suggestedCase.title}
                </Link>
                .
              </Alert>
            </div>
          )}
          {!incident.merged.primaryId && (
            <div className="mt-4">
              <Alert>Niciun articol nu are data publicării: folosiți formularul detaliat de mai jos și completați-o.</Alert>
            </div>
          )}
          <div className="mt-6">
            <IncidentDecision
              candidateId={c.id}
              token={incident.token}
              articleCount={incident.members.length}
              canApprove={Boolean(incident.merged.primaryId)}
              requiresSecondEditor={requireIndependentApproval()}
              suggestedCase={incident.suggestedCase}
            />
          </div>
        </Section>
      )}

      {c.summary && (
        <Section title="Rezumatul publicației">
          <p className="text-[0.9375rem] leading-relaxed text-ink-2">{c.summary}</p>
        </Section>
      )}

      {e && (
        <Section
          title="Analiză automată"
          description={
            <>
              {c.extractionMethod === "anthropic" ? `Model AI (${c.aiModel ?? "necunoscut"})` : "Reguli automate (fără AI)"} · metodologia{" "}
              {c.methodologyVersion} · {c.analyzedAt && formatRomanianDateTime(c.analyzedAt)}
              {c.fetchStatus && <span className="block">{FETCH_STATUS_LABELS[c.fetchStatus] ?? c.fetchStatus}</span>}
            </>
          }
        >
          <Alert>
            Rezultat automat, neverificat. Poate conține erori: verificați fiecare informație în articolul original. Clasificarea automată nu este o
            dovadă.
          </Alert>
          <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink">{e.classification_reason}</p>
          {c.analysisNotes && <p className="mt-2 text-[0.9375rem] text-muted">{c.analysisNotes}</p>}

          <dl className="mt-5 divide-y divide-line border-y border-line">
            {EVIDENCE_FIELDS.map((field) => {
              const quotes = e.supporting_evidence.filter((q) => q.field === field);
              const unsupported = e.unsupported_fields.includes(field);
              return (
                <div key={field} className="grid gap-1 py-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-[0.9375rem] text-muted">{EVIDENCE_FIELD_LABELS[field]}</dt>
                  <dd className="min-w-0 text-[0.9375rem] text-ink">
                    {fieldValue(e, field)}
                    {unsupported && <span className="ml-2 text-[0.875rem] text-accent">fără citat verificat</span>}
                    {quotes.map((q, i) => (
                      <blockquote key={i} className="mt-1.5 border-l-2 border-line-strong pl-3 text-[0.9375rem] leading-relaxed text-ink-2">
                        „{q.quote}”
                      </blockquote>
                    ))}
                  </dd>
                </div>
              );
            })}
          </dl>

          {e.contradictions.length > 0 && (
            <div className="mt-5">
              <h3 className="text-[0.9375rem] font-medium text-ink">Contradicții semnalate</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.9375rem] text-ink-2">
                {e.contradictions.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          {e.notes.length > 0 && (
            <div className="mt-5">
              <h3 className="text-[0.9375rem] font-medium text-ink">Note de validare</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.9375rem] text-muted">
                {e.notes.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          )}
        </Section>
      )}

      {c.duplicates.length > 0 && (
        <Section title="Posibile duplicate" description="Sugestii calculate automat. Nimic nu este unit automat: decideți dacă articolul descrie același incident.">
          <ul className="divide-y divide-line border-y border-line">
            {c.duplicates.map((d) => (
              <li key={`${d.kind}-${d.id}`} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <DuplicateBadge level={d.level} />
                  <span className="text-[0.875rem] text-muted">
                    {d.kind === "case" ? "Caz" : "Alt articol descoperit"} · scor {d.score.toFixed(2).replace(".", ",")}
                  </span>
                </div>
                <Link href={d.kind === "case" ? `/admin/cazuri/${d.id}` : `/admin/candidati/${d.id}`} className="mt-1 block text-[0.9375rem] text-ink underline-offset-4 hover:underline">
                  {d.title || "(fără titlu)"}
                </Link>
                {d.kind === "case" && (
                  <span className="text-[0.875rem] text-muted">
                    Identificator <code>{d.id}</code>
                  </span>
                )}
                <p className="mt-1 text-[0.875rem] text-ink-2">{d.reasons.join(" ")}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {reviewable && (
        <>
          <Section title="Alte acțiuni pentru acest articol" id="decizie">
            <CandidateDecisions candidate={ref} status={c.status} reviewNote={c.reviewNote} />
          </Section>
          <Section
            title="Adaugă la un caz existent"
            id="asociaza"
            description="Dacă articolul relatează un incident deja înregistrat, adăugați-l ca sursă suplimentară a acelui caz."
          >
            <AssociateForm
              candidate={ref}
              suggestedCaseId={suggestedCase}
              article={{ url: c.url, title: c.title, publicationName: article.publicationName ?? "", publishedOn: article.publishedOn ?? "" }}
            />
          </Section>
          <Section
            title="Creează un caz din acest articol (formular detaliat)"
            id="aproba"
            description="Doar pentru acest articol, ca ciornă. Câmpurile sunt precompletate din analiza automată. Corectați-le după articolul original; ce nu este afirmat explicit rămâne necunoscut."
          >
            <CaseForm mode="create" allowDemoUrls={isDemoMode()} candidate={ref} initial={caseFieldsFromExtraction(e)} initialArticle={article} />
          </Section>
        </>
      )}
      {c.status === "failed" && (
        <Section title="Decizie">
          <CandidateDecisions candidate={ref} status={c.status} reviewNote={c.reviewNote} />
        </Section>
      )}
    </AdminPage>
  );
}
