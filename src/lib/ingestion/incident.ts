import { sourceRank } from "./source-ranking";
import type { CaseFields } from "@/lib/admin/validation";
import { stripDiacritics } from "@/lib/geography/counties";
import type { Extraction } from "./extraction";

/**
 * Combines the facts extracted from several articles about the same
 * incident into one proposed case (pure; safe in client components).
 *
 * Rules (see docs/AI_METHODOLOGY.md, "Incident groups"):
 * - a field is filled only when at least one article states it;
 * - when articles state different values, the field is left empty (unknown)
 *   and the disagreement is listed for the editor: nothing is guessed;
 * - an incident date that is more precise and consistent with the others wins
 *   ("2026-03" and "2026-03-14" give "2026-03-14");
 * - the victim count is the stated count; ages are matched by position;
 * - the primary article is the earliest dated article whose page was read.
 */

export interface IncidentMember {
  id: string;
  title: string;
  url: string;
  publicationName: string | null;
  publishedOn: string | null;
  fetchStatus: string | null;
  extraction: Extraction | null;
}

export type MergeField =
  | "incident_date"
  | "county"
  | "locality"
  | "area_type"
  | "victim_count"
  | "victim_age"
  | "perpetrator_relationship"
  | "previous_domestic_violence"
  | "previous_protection_order"
  | "previous_threats";

export interface MergeConflict {
  field: MergeField;
  /** The distinct values stated, as displayed strings. */
  values: string[];
}

export type IncidentWarning = "attempted" | "multiple_incidents" | "not_relevant" | "outside_romania_or_unknown_county" | "contradictions";

export interface MergedIncident {
  /** Proposed case fields (classification is decided by the editor's action). */
  fields: Omit<CaseFields, "classificationStatus" | "internalNotes" | "displayTitle">;
  conflicts: MergeConflict[];
  warnings: IncidentWarning[];
  /** Member to use as the primary source (null when no member has a publication date). */
  primaryId: string | null;
  /** Members that can become case sources (they have a publication date). */
  attachable: string[];
  /** Members without a publication date (they stay in the queue). */
  undated: string[];
}

type Value = string | number | boolean;

function key(v: Value): string {
  return typeof v === "string" ? stripDiacritics(v).toLowerCase().replace(/\s+/g, " ").trim() : String(v);
}

/** Single agreed value, or a conflict. Values are compared case- and diacritics-insensitively. */
function agree<T extends Value>(field: MergeField, values: (T | null | undefined)[], conflicts: MergeConflict[]): T | null {
  const seen = new Map<string, T>();
  for (const v of values) if (v !== null && v !== undefined && !seen.has(key(v))) seen.set(key(v), v);
  if (seen.size === 0) return null;
  if (seen.size === 1) return [...seen.values()][0];
  conflicts.push({ field, values: [...seen.values()].map(String) });
  return null;
}

/** Most precise date consistent with all others ("2026", "2026-03", "2026-03-14"), or a conflict. */
export function mergeDates(dates: { date: string; precision: "day" | "month" | "year" }[], conflicts: MergeConflict[]): { date: string; precision: "day" | "month" | "year" } | null {
  if (!dates.length) return null;
  const sorted = [...dates].sort((a, b) => b.date.length - a.date.length);
  const best = sorted[0];
  if (sorted.every((d) => best.date.startsWith(d.date))) return best;
  conflicts.push({ field: "incident_date", values: [...new Set(dates.map((d) => d.date))] });
  return null;
}

export function mergeIncident(members: IncidentMember[]): MergedIncident {
  const conflicts: MergeConflict[] = [];
  const ex = members.map((m) => m.extraction).filter((e): e is Extraction => Boolean(e));

  const date = mergeDates(
    ex.filter((e) => e.incident_date && e.incident_date_precision).map((e) => ({ date: e.incident_date!, precision: e.incident_date_precision! })),
    conflicts,
  );
  const countyCode = agree("county", ex.map((e) => e.county), conflicts);
  const locality = agree("locality", ex.map((e) => e.locality), conflicts);
  const areaType = agree("area_type", ex.map((e) => e.area_type), conflicts);
  const relationship = agree("perpetrator_relationship", ex.map((e) => e.perpetrator_relationship), conflicts);
  const previousViolence = agree("previous_domestic_violence", ex.map((e) => e.previous_domestic_violence), conflicts);
  const protectionOrder = agree("previous_protection_order", ex.map((e) => e.previous_protection_order), conflicts);
  const threats = agree("previous_threats", ex.map((e) => e.previous_threats), conflicts);

  // Victim count: the stated count, else the number of victims listed; one when nothing is stated.
  const statedCounts = ex.map((e) => e.victim_count ?? (e.victims.length ? e.victims.length : null));
  const anyCount = statedCounts.some((c) => c !== null);
  const agreedCount = agree("victim_count", statedCounts, conflicts);
  const victimCount = anyCount ? agreedCount : 1;
  const victimAges: (number | null)[] = [];
  if (victimCount !== null) {
    for (let i = 0; i < victimCount; i++) {
      const before = conflicts.length;
      victimAges.push(agree("victim_age", ex.map((e) => e.victims[i]?.age ?? null), conflicts));
      // Merge age conflicts into one entry per position, labelled with the position when there are several victims.
      if (conflicts.length > before && victimCount > 1) conflicts[conflicts.length - 1].values = conflicts[conflicts.length - 1].values.map((v) => `victima ${i + 1}: ${v}`);
    }
  }

  const warnings = new Set<IncidentWarning>();
  for (const e of ex) {
    if (e.incident_type === "attempted_homicide") warnings.add("attempted");
    if (e.multiple_incidents) warnings.add("multiple_incidents");
    if (e.contradictions.length) warnings.add("contradictions");
  }
  if (ex.length && ex.every((e) => e.classification === "not_relevant")) warnings.add("not_relevant");
  if (!countyCode && !conflicts.some((c) => c.field === "county")) warnings.add("outside_romania_or_unknown_county");

  const dated = members.filter((m) => m.publishedOn);
  // The case shows one publication: an article that was read, from the most trusted site (source-ranking.ts).
  const primary =
    [...dated].sort((a, b) => {
      const rank = sourceRank(a.url) - sourceRank(b.url);
      const read = Number(b.fetchStatus === "fetched") - Number(a.fetchStatus === "fetched");
      return read || rank || a.publishedOn!.localeCompare(b.publishedOn!) || a.id.localeCompare(b.id);
    })[0] ?? null;

  return {
    fields: {
      incidentDate: date?.date ?? null,
      incidentDatePrecision: date?.precision ?? null,
      countyCode,
      locality,
      areaType,
      victimCount,
      victimAges,
      perpetratorRelationship: relationship,
      previousViolenceReported: previousViolence,
      protectionOrderIssued: protectionOrder,
      previousThreatsDocumented: threats,
    },
    conflicts,
    warnings: [...warnings],
    primaryId: primary?.id ?? null,
    attachable: dated.map((m) => m.id),
    undated: members.filter((m) => !m.publishedOn).map((m) => m.id),
  };
}

export const MERGE_FIELD_LABELS: Record<MergeField, string> = {
  incident_date: "Data incidentului",
  county: "Județul",
  locality: "Localitatea",
  area_type: "Mediul",
  victim_count: "Numărul de victime",
  victim_age: "Vârsta victimei",
  perpetrator_relationship: "Relația cu autorul",
  previous_domestic_violence: "Violență anterioară",
  previous_protection_order: "Ordin de protecție",
  previous_threats: "Amenințări anterioare",
};

export const INCIDENT_WARNING_LABELS: Record<IncidentWarning, string> = {
  attempted: "Cel puțin un articol descrie o tentativă, nu un omor consumat.",
  multiple_incidents: "Cel puțin un articol pare să descrie mai multe incidente.",
  not_relevant: "Analiza automată consideră articolele probabil irelevante.",
  outside_romania_or_unknown_county: "Județul nu este menționat: verificați că incidentul a avut loc în România.",
  contradictions: "Analiza a găsit contradicții în cel puțin un articol.",
};
