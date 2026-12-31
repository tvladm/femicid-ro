import { z } from "zod";
import { RELATIONSHIPS } from "@/lib/admin/validation";
import { COUNTIES, isCountyCode, toSlug, type CountyCode } from "@/lib/geography/counties";
import { countyInHeadline, countyOfPlace, isVillageIn } from "@/lib/geography/cities";
import { FOREIGN_PLACE, lastYearDate } from "./heuristic";
import { foldRomanian, quoteKey, truncate } from "./text";

/**
 * Structured extraction of a candidate news article.
 *
 * Both analysers (the rule-based heuristic and the optional LLM) return
 * `ModelExtraction`; `sanitizeExtraction` then validates it against the
 * article itself: unknown counties are dropped, impossible values become
 * null, and every evidence quote must actually appear in the article (quotes
 * that cannot be found are removed). The result is never published directly:
 * an editor reviews every candidate.
 *
 * Changing these rules or the prompt means bumping METHODOLOGY_VERSION and
 * documenting the change in docs/AI_METHODOLOGY.md.
 */
export const METHODOLOGY_VERSION = "2026-12-v14";

export const EVIDENCE_FIELDS = [
  "classification",
  "incident_type",
  "report_type",
  "incident_date",
  "county",
  "locality",
  "area_type",
  "victim_count",
  "victim_age",
  "perpetrator_relationship",
  "previous_domestic_violence",
  "previous_protection_order",
  "previous_threats",
] as const;
export type EvidenceField = (typeof EVIDENCE_FIELDS)[number];

/** Schema the analysers must return (also sent to the LLM as a strict JSON schema). */
export const ModelExtractionSchema = z.object({
  is_candidate: z.boolean().describe("True only if the article reports the killing of a woman or girl that may meet the femicide criteria."),
  classification: z.enum(["possible_femicide", "requires_review", "not_relevant"]),
  incident_type: z.enum(["completed_homicide", "attempted_homicide", "unclear"]),
  report_type: z.enum(["new_incident", "follow_up", "historical", "unclear"]),
  multiple_incidents: z.boolean(),
  incident_date: z.string().nullable().describe("YYYY-MM-DD, YYYY-MM or YYYY, only if the article states it (also as \"3 martie anul trecut\"); never the publication date itself."),
  incident_date_precision: z.enum(["day", "month", "year"]).nullable(),
  county: z.string().nullable().describe("Romanian county name (or București) explicitly stated in the article."),
  locality: z.string().nullable(),
  area_type: z.enum(["urban", "rural"]).nullable(),
  victim_count: z.number().int().nullable(),
  victims: z.array(z.object({ age: z.number().int().nullable() })),
  perpetrator_relationship: z.enum(RELATIONSHIPS).nullable(),
  previous_domestic_violence: z.boolean().nullable(),
  previous_protection_order: z.boolean().nullable(),
  previous_threats: z.boolean().nullable(),
  classification_reason: z.string().describe("Short explanation in Romanian."),
  supporting_evidence: z.array(z.object({ field: z.enum(EVIDENCE_FIELDS), quote: z.string() })),
  contradictions: z.array(z.string()),
});
export type ModelExtraction = z.infer<typeof ModelExtractionSchema>;

/**
 * Which part of the published definition a killing meets (/metodologie, UN
 * statistical framework): the killer is her partner, her family, or somebody
 * else with a gender-related motive.
 */
export const FEMICIDE_BASES = ["partner", "family", "gender_motive", "none"] as const;
export type FemicideBasis = (typeof FEMICIDE_BASES)[number];

/**
 * What the AI must answer: its classification is a final decision (owner's
 * choice, 24 December 2026), so it has no "requires_review". The stored
 * form keeps the three values, which the rule-based analyser still uses.
 */
export const AiExtractionSchema = ModelExtractionSchema.extend({
  classification: z.enum(["possible_femicide", "not_relevant"]),
  femicide_basis: z.enum(FEMICIDE_BASES),
});

/** Stored form (candidate_articles.extraction). */
export interface Extraction extends Omit<ModelExtraction, "county"> {
  county: CountyCode | null;
  requires_human_review: true;
  /** Only in AI analyses since 2026-12-v13. */
  femicide_basis?: FemicideBasis | null;
  /** Fields with a value but without a verified quote. */
  unsupported_fields: EvidenceField[];
  /** Notes from validation, in Romanian. */
  notes: string[];
}

export const StoredExtractionSchema = ModelExtractionSchema.extend({
  county: z.string().nullable(),
  requires_human_review: z.literal(true),
  femicide_basis: z.enum(FEMICIDE_BASES).nullish(),
  unsupported_fields: z.array(z.enum(EVIDENCE_FIELDS)),
  notes: z.array(z.string()),
});

export interface SourceMaterial {
  title: string;
  summary: string | null;
  text: string;
}

/** Resolves a county name or code (diacritics- and case-insensitive). */
export function resolveCounty(value: string | null): CountyCode | null {
  if (!value) return null;
  const raw = value.trim();
  if (isCountyCode(raw.toUpperCase()) && raw.length <= 2) return raw.toUpperCase() as CountyCode;
  const slug = toSlug(raw.replace(/^(jude[tț]ul|jud\.?|municipiul)\s+/i, ""));
  if (slug === "bucuresti" || slug === "municipiul-bucuresti") return "B";
  return COUNTIES.find((c) => c.slug === slug)?.code ?? null;
}

function validDate(value: string | null, precision: string | null, today: string): boolean {
  if (!value || !precision) return false;
  const pattern = precision === "day" ? /^\d{4}-\d{2}-\d{2}$/ : precision === "month" ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}$/;
  if (!pattern.test(value)) return false;
  if (precision === "day") {
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return false;
  }
  return Number(value.slice(0, 4)) >= 2000 && value <= today.slice(0, value.length);
}

const FIELD_HAS_VALUE: Record<EvidenceField, (e: Extraction) => boolean> = {
  classification: () => false,
  incident_type: (e) => e.incident_type !== "unclear",
  report_type: (e) => e.report_type !== "unclear" && e.report_type !== "new_incident",
  incident_date: (e) => e.incident_date !== null,
  county: (e) => e.county !== null,
  locality: (e) => e.locality !== null,
  area_type: (e) => e.area_type !== null,
  victim_count: (e) => e.victim_count !== null,
  victim_age: (e) => e.victims.some((v) => v.age !== null),
  perpetrator_relationship: (e) => e.perpetrator_relationship !== null,
  previous_domestic_violence: (e) => e.previous_domestic_violence !== null,
  previous_protection_order: (e) => e.previous_protection_order !== null,
  previous_threats: (e) => e.previous_threats !== null,
};

/** Validates an analyser's output against the article; never throws. */
export function sanitizeExtraction(raw: ModelExtraction & { femicide_basis?: FemicideBasis }, source: SourceMaterial, today: string): Extraction {
  const notes: string[] = [];
  const county = resolveCounty(raw.county);
  if (raw.county && !county) notes.push(`Județul „${truncate(raw.county, 60)}” nu a fost recunoscut și a fost ignorat.`);

  let incidentDate = raw.incident_date;
  let precision = raw.incident_date_precision;
  if (incidentDate !== null || precision !== null) {
    if (!validDate(incidentDate, precision, today)) {
      notes.push("Data incidentului propusă nu este validă și a fost ignorată.");
      incidentDate = null;
      precision = null;
    }
  }

  const victimCount = raw.victim_count !== null && raw.victim_count >= 1 && raw.victim_count <= 20 ? raw.victim_count : null;
  if (raw.victim_count !== null && victimCount === null) notes.push("Numărul de victime propus nu este plauzibil și a fost ignorat.");
  const victims = raw.victims.slice(0, victimCount ?? 20).map((v) => ({ age: v.age !== null && v.age >= 0 && v.age <= 120 ? v.age : null }));

  // Evidence must be found verbatim (ignoring case, diacritics and punctuation).
  const haystack = quoteKey([source.title, source.summary ?? "", source.text].join("\n"));
  const evidence: Extraction["supporting_evidence"] = [];
  let dropped = 0;
  for (const item of raw.supporting_evidence.slice(0, 30)) {
    const quote = truncate(item.quote.trim(), 400);
    const key = quoteKey(quote.replace(/…$/, ""));
    if (key.length >= 8 && haystack.includes(key)) {
      if (evidence.length < 15 && !evidence.some((e) => e.field === item.field && e.quote === quote)) evidence.push({ field: item.field, quote });
    } else {
      dropped++;
    }
  }
  if (dropped) notes.push(`${dropped === 1 ? "Un citat nu a putut fi regăsit" : `${dropped} citate nu au putut fi regăsite`} în articol și ${dropped === 1 ? "a fost eliminat" : "au fost eliminate"}.`);

  const extraction: Extraction = {
    is_candidate: raw.is_candidate,
    classification: raw.classification,
    incident_type: raw.incident_type,
    report_type: raw.report_type,
    multiple_incidents: raw.multiple_incidents,
    incident_date: incidentDate,
    incident_date_precision: incidentDate ? precision : null,
    county,
    locality: raw.locality?.trim() ? truncate(raw.locality.trim(), 120) : null,
    area_type: raw.area_type,
    victim_count: victimCount,
    victims,
    perpetrator_relationship: raw.perpetrator_relationship,
    previous_domestic_violence: raw.previous_domestic_violence,
    previous_protection_order: raw.previous_protection_order,
    previous_threats: raw.previous_threats,
    classification_reason: truncate(raw.classification_reason.trim() || "Fără explicație.", 1200),
    supporting_evidence: evidence,
    contradictions: raw.contradictions.map((c) => truncate(c.trim(), 400)).filter(Boolean).slice(0, 10),
    requires_human_review: true,
    ...(raw.femicide_basis ? { femicide_basis: raw.femicide_basis } : {}),
    unsupported_fields: [],
    notes,
  };
  // A verdict that names no part of the definition is not one.
  if (extraction.femicide_basis === "none" && extraction.classification === "possible_femicide") {
    extraction.classification = "not_relevant";
    extraction.is_candidate = false;
    notes.push("Analiza nu a indicat niciun criteriu din definiția femicidului, deci articolul nu este tratat ca femicid.");
  }
  // A non-candidate cannot be "possible femicide".
  if (!extraction.is_candidate && extraction.classification === "possible_femicide") extraction.classification = "requires_review";
  extraction.unsupported_fields = EVIDENCE_FIELDS.filter(
    (f) => FIELD_HAS_VALUE[f](extraction) && !evidence.some((e) => e.field === f),
  );
  return extraction;
}

/**
 * A later report (trial, sentence) left without a date although the article
 * says when it happened, relative to itself: "22 iunie anul trecut". Without a
 * date such a report is rejected as being about an older case. Other facts,
 * other kinds of report and dates already given are left as they are.
 */
export function withStatedDate(e: Extraction, source: SourceMaterial, publishedOn: string | null, today: string): Extraction {
  if (e.incident_date || e.classification !== "possible_femicide" || (e.report_type !== "follow_up" && e.report_type !== "historical")) return e;
  const stated = lastYearDate([source.title, source.summary ?? "", source.text].join("\n"), publishedOn);
  if (!stated || !validDate(stated.date, stated.precision, today)) return e;
  return {
    ...e,
    incident_date: stated.date,
    incident_date_precision: stated.precision,
    supporting_evidence: [...e.supporting_evidence, { field: "incident_date", quote: truncate(stated.quote, 400) }],
    notes: [...e.notes, "Data incidentului a fost calculată din „anul trecut”, față de data publicării articolului."],
  };
}

type PlaceFacts = Pick<Extraction, "county" | "locality" | "area_type" | "supporting_evidence">;

/** County of the city the report names. A village that only shares a city's name, or a killing abroad, gives none. */
function countyOfLocality(e: PlaceFacts, title: string): CountyCode | null {
  if (!e.locality) return null;
  const village = [title, ...e.supporting_evidence.map((s) => s.quote)].some((t) => isVillageIn(e.locality!, t));
  return countyOfPlace(e.locality, village ? "rural" : e.area_type);
}

/**
 * The county of a report that states only a city ("în Buzău") or whose
 * headline states where the killing happened. The AI is told to give a county
 * only when the article names one, and many articles name just the city.
 */
export function countyOfReport(e: PlaceFacts | null, title: string): CountyCode | null {
  if (e?.county) return e.county;
  if (FOREIGN_PLACE.test(foldRomanian(title))) return null;
  return (e && countyOfLocality(e, title)) ?? countyInHeadline(title);
}

/** Fills in the county of an AI extraction from the city it names, with the same quote as evidence. */
export function withCounty(e: Extraction, title: string): Extraction {
  if (e.county || e.classification === "not_relevant") return e;
  const county = countyOfReport(e, title);
  if (!county) return e;
  const fromLocality = countyOfLocality(e, title) !== null;
  const quote = fromLocality ? e.supporting_evidence.find((s) => s.field === "locality")?.quote : truncate(title, 400);
  return {
    ...e,
    county,
    supporting_evidence: quote ? [...e.supporting_evidence, { field: "county", quote }] : e.supporting_evidence,
    unsupported_fields: quote ? e.unsupported_fields : [...e.unsupported_fields, "county"],
    notes: [...e.notes, `Județul a fost completat din ${fromLocality ? "localitatea numită în articol" : "locul numit în titlu"}.`],
  };
}

/** Parses a stored extraction (tolerant: returns null for missing/invalid data). */
export function readExtraction(value: unknown): Extraction | null {
  const parsed = StoredExtractionSchema.safeParse(value);
  if (!parsed.success) return null;
  return { ...parsed.data, county: resolveCounty(parsed.data.county) } as Extraction;
}
