import type { ArticleFields, CaseFields } from "@/lib/admin/validation";
import type { EvidenceField, Extraction } from "./extraction";

/** Romanian labels for the review queue (pure; safe in client components). */

export type CandidateStatusKey =
  | "queued"
  | "pending_review"
  | "likely_irrelevant"
  | "needs_verification"
  | "saved"
  | "approved"
  | "associated"
  | "rejected"
  | "failed";

export const CANDIDATE_STATUS_LABELS: Record<CandidateStatusKey, string> = {
  queued: "În coadă",
  pending_review: "De analizat",
  likely_irrelevant: "Probabil irelevant",
  needs_verification: "Necesită verificare",
  saved: "Salvat pentru mai târziu",
  approved: "Aprobat (caz creat)",
  associated: "Adăugat la un caz",
  rejected: "Respins",
  failed: "Eșuat",
};

export const CANDIDATE_FILTERS = [
  { key: "open", label: "De analizat" },
  { key: "weak", label: "Semnale slabe" },
  { key: "needs_verification", label: "Necesită verificare" },
  { key: "saved", label: "Salvate" },
  { key: "likely_irrelevant", label: "Probabil irelevante" },
  { key: "duplicates", label: "Posibile duplicate" },
  { key: "queued", label: "În coadă" },
  { key: "failed", label: "Eșuate" },
  { key: "approved", label: "Aprobate" },
  { key: "associated", label: "Adăugate la cazuri" },
  { key: "rejected", label: "Respinse" },
  { key: "all", label: "Toate" },
] as const;
export type CandidateFilterKey = (typeof CANDIDATE_FILTERS)[number]["key"];

export const AI_CLASSIFICATION_LABELS: Record<Extraction["classification"], string> = {
  possible_femicide: "Posibil femicid",
  requires_review: "Necesită analiză",
  not_relevant: "Probabil irelevant",
};

export const INCIDENT_TYPE_LABELS: Record<Extraction["incident_type"], string> = {
  completed_homicide: "Omor consumat",
  attempted_homicide: "Tentativă",
  unclear: "Neclar",
};

export const REPORT_TYPE_LABELS: Record<Extraction["report_type"], string> = {
  new_incident: "Incident nou",
  follow_up: "Relatare ulterioară (anchetă, proces)",
  historical: "Relatare despre un caz mai vechi",
  unclear: "Neclar",
};

export const FETCH_STATUS_LABELS: Record<string, string> = {
  fetched: "Pagina a fost citită",
  robots_disallowed: "Pagina nu a fost citită: robots.txt nu permite (analiză doar pe titlu și rezumat)",
  unavailable: "Pagina nu este disponibilă sau are acces restricționat (analiză doar pe titlu și rezumat)",
  not_html: "Adresa nu indică o pagină web (analiză doar pe titlu și rezumat)",
  metadata_only: "Conținut cu acces restricționat: s-au folosit doar titlul și descrierea publică",
};

export const ORIGIN_LABELS = { feed: "Monitorizare automată", backfill: "Căutare istorică", manual: "Import manual", batch: "Import în lot" } as const;

export const EVIDENCE_FIELD_LABELS: Record<EvidenceField, string> = {
  classification: "Clasificare",
  incident_type: "Tipul faptei",
  report_type: "Tipul relatării",
  incident_date: "Data incidentului",
  county: "Județ",
  locality: "Localitate",
  area_type: "Mediu",
  victim_count: "Număr de victime",
  victim_age: "Vârsta victimei",
  perpetrator_relationship: "Relația cu autorul",
  previous_domestic_violence: "Violență anterioară",
  previous_protection_order: "Ordin de protecție",
  previous_threats: "Amenințări anterioare",
};

export const RUN_STATUS_LABELS = {
  running: "În desfășurare",
  succeeded: "Reușită",
  partial: "Cu erori",
  failed: "Eșuată",
  skipped: "Omisă",
} as const;

export const RUN_TRIGGER_LABELS = { schedule: "Programată", manual: "Manuală", import: "Import" } as const;

export const REJECTION_REASONS = [
  "Nu descrie uciderea unei femei.",
  "Tentativă, nu omor consumat.",
  "Relatare despre un caz deja înregistrat.",
  "Informații insuficiente sau neverificabile.",
  "Nu este în România.",
] as const;

/** Case form values proposed from an extraction (the editor corrects them before saving). */
export function caseFieldsFromExtraction(e: Extraction | null): CaseFields {
  const count = e?.victim_count ?? (e?.victims.length ? e.victims.length : 1);
  return {
    displayTitle: null,
    incidentDate: e?.incident_date ?? null,
    incidentDatePrecision: e?.incident_date ? e.incident_date_precision : null,
    countyCode: e?.county ?? null,
    locality: e?.locality ?? null,
    areaType: e?.area_type ?? null,
    victimCount: count,
    victimAges: Array.from({ length: count }, (_, i) => e?.victims[i]?.age ?? null),
    perpetratorRelationship: e?.perpetrator_relationship ?? null,
    previousViolenceReported: e?.previous_domestic_violence ?? null,
    protectionOrderIssued: e?.previous_protection_order ?? null,
    previousThreatsDocumented: e?.previous_threats ?? null,
    classificationStatus: "needs_verification",
    internalNotes: null,
  };
}

export function articleFieldsFromCandidate(c: { url: string; title: string; publicationName: string | null; publishedOn: string | null }): Partial<ArticleFields> {
  return { url: c.url, title: c.title, publicationName: c.publicationName ?? "", publishedOn: c.publishedOn ?? "" };
}
