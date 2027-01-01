import { COUNTIES } from "@/lib/geography/counties";
import { CASE_FIELD_LABELS, CLASSIFICATION_LABELS, WORKFLOW_STATUS_LABELS } from "./workflow";

/** Romanian descriptions of audit actions (pure; used by the admin UI). */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "case.created": "a creat cazul",
  "case.updated": "a modificat cazul",
  "case.deleted": "a șters ciorna",
  "case.submitted_for_review": "a trimis cazul la verificare",
  "case.published": "a publicat cazul",
  "case.republished": "a republicat cazul",
  "case.unpublished": "a retras cazul de pe site",
  "case.returned_to_draft": "a întors cazul la ciornă",
  "case.merged": "a unit cazul cu alt caz",
  "case.merge_received": "a unit alt caz în acesta",
  "case.unmerged": "a separat cazul de cazul cu care fusese unit",
  "case.merge_released": "a separat un caz unit în acesta",
  "case.merge_confirmed": "a verificat din nou unirea cu alt caz",
  "case.merge_unread": "nu a putut verifica din nou unirea cu alt caz: articolele nu s-au putut citi",
  "case.primary_article_changed": "a schimbat sursa principală",
  "case.source_chosen": "a ales articolul afișat pentru caz",
  "article.added": "a adăugat o sursă",
  "article.updated": "a modificat o sursă",
  "article.removed": "a eliminat o sursă",
  "administrator.granted": "a acordat acces de administrare",
  "administrator.role_changed": "a schimbat rolul unui cont",
  "administrator.deactivated": "a dezactivat un cont",
  "administrator.reactivated": "a reactivat un cont",
  "administrator.mfa_enrolled": "a configurat autentificarea în doi pași",
  "administrator.mfa_reset": "a resetat autentificarea în doi pași a unui cont",
  "administrator.password_changed": "a schimbat parola",
  "settings.updated": "a modificat setările setului de date",
  "dataset.demo_imported": "a importat setul de date demonstrativ",
  "candidate.imported": "a importat un articol",
  "candidate.batch_imported": "a importat un lot de articole",
  "candidate.approved": "a creat un caz dintr-un articol descoperit",
  "candidate.associated": "a adăugat un articol descoperit la un caz",
  "candidate.rejected": "a respins un articol descoperit",
  "candidate.needs_verification": "a marcat un articol pentru verificare",
  "candidate.saved": "a salvat un articol pentru mai târziu",
  "candidate.pending_review": "a readus un articol la analiză",
  "candidate.requeued": "a cerut reanalizarea unui articol",
  "candidate.bulk_requeued": "a trimis articolele la reanaliză cu AI",
  "source.created": "a adăugat o sursă monitorizată",
  "source.updated": "a modificat o sursă monitorizată",
  "source.deleted": "a șters o sursă monitorizată",
  "source.enabled": "a activat o sursă monitorizată",
  "backfill.created": "a pornit o căutare istorică",
  "backfill.cancelled": "a oprit o căutare istorică",
  "incident.approved": "a creat un caz dintr-un grup de articole",
  "incident.published": "a aprobat și publicat un caz dintr-un grup de articole",
  "incident.associated": "a adăugat un grup de articole la un caz",
  "incident.rejected": "a respins un grup de articole",
  "candidate.detached": "a scos un articol dintr-un grup",
  "ingestion.settings_updated": "a modificat limitele de procesare",
  "duplicates.checked": "a cerut verificarea duplicatelor cu AI",
  "case.listed": "a marcat cazul ca fiind pe lista Stop Femicidelor",
  "candidate.listed": "a importat un articol despre un caz de pe lista Stop Femicidelor",
  "case.definition_checked": "a verificat cazul după definiția femicidului",
  "definition.check_started": "a început verificarea cazurilor publicate după definiția femicidului",
  "counties.filled": "a completat județele lipsă din orașele numite în articole",
  "message.solved": "a marcat un mesaj ca rezolvat",
  "message.reopened": "a mutat un mesaj înapoi la cele noi",
  "message.deleted": "a șters un mesaj",
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

const ARTICLE_FIELD_LABELS: Record<string, string> = {
  url: "Adresă",
  title: "Titlu original",
  publicationName: "Publicație",
  publishedOn: "Data publicării",
  primaryArticleId: "Sursa principală",
};

export function fieldLabel(field: string): string {
  return CASE_FIELD_LABELS[field] ?? ARTICLE_FIELD_LABELS[field] ?? field;
}

/** Human-readable value for a changed field in the history view. */
export function formatAuditValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "necunoscut";
  if (typeof value === "boolean") return value ? "da" : "nu";
  if (field === "countyCode") return COUNTIES.find((c) => c.code === value)?.name ?? String(value);
  if (field === "classificationStatus") return CLASSIFICATION_LABELS[value as keyof typeof CLASSIFICATION_LABELS] ?? String(value);
  if (field === "workflowStatus") return WORKFLOW_STATUS_LABELS[value as keyof typeof WORKFLOW_STATUS_LABELS] ?? String(value);
  if (Array.isArray(value)) return value.length ? value.map((v) => (v === null ? "necunoscută" : String(v))).join(", ") : "—";
  return String(value);
}
