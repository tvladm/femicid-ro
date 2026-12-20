import { z } from "zod";
import { COUNTY_CODES } from "@/lib/geography/counties";
import type { DatePrecision } from "@/types/case";
import { normalizeArticleUrl } from "./urls";

/**
 * Server-side validation of administrative forms. Every Server Action parses
 * its FormData through these schemas; the database constraints repeat the
 * essential rules.
 *
 * Form convention: an empty field means "unknown" and becomes null.
 */

export const WORKFLOW_STATUSES = ["draft", "in_review", "published", "unpublished", "merged"] as const;
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];

export const CLASSIFICATION_STATUSES = ["meets_criteria", "needs_verification", "insufficient_information", "excluded"] as const;
export type ClassificationStatus = (typeof CLASSIFICATION_STATUSES)[number];

export const RELATIONSHIPS = ["husband", "former_husband", "partner", "former_partner", "family_member", "acquaintance", "stranger"] as const;
export const MAX_VICTIMS = 20;

export type FieldErrors = Partial<Record<string, string>>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Cel mult ${max} de caractere.`)
    .transform((v) => (v === "" ? null : v));

const triState = z.enum(["", "true", "false"]).transform((v) => (v === "" ? null : v === "true"));

function isRealDay(value: string): boolean {
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Validates a partial date against its precision; returns an error message or null. */
export function partialDateError(value: string, precision: DatePrecision, today: string): string | null {
  const patterns: Record<DatePrecision, RegExp> = {
    day: /^\d{4}-\d{2}-\d{2}$/,
    month: /^\d{4}-(0[1-9]|1[0-2])$/,
    year: /^\d{4}$/,
  };
  if (!patterns[precision].test(value) || (precision === "day" && !isRealDay(value))) {
    return { day: "Introduceți o dată validă.", month: "Alegeți luna și anul.", year: "Introduceți anul (patru cifre)." }[precision];
  }
  if (Number(value.slice(0, 4)) < 2000) return "Data trebuie să fie după anul 2000.";
  if (value > today.slice(0, value.length)) return "Data incidentului nu poate fi în viitor.";
  return null;
}

export interface CaseFields {
  displayTitle: string | null;
  incidentDate: string | null;
  incidentDatePrecision: DatePrecision | null;
  countyCode: string | null;
  locality: string | null;
  areaType: "urban" | "rural" | null;
  victimCount: number | null;
  victimAges: (number | null)[];
  perpetratorRelationship: (typeof RELATIONSHIPS)[number] | null;
  previousViolenceReported: boolean | null;
  protectionOrderIssued: boolean | null;
  previousThreatsDocumented: boolean | null;
  classificationStatus: ClassificationStatus;
  internalNotes: string | null;
}

const caseSchema = z.object({
  displayTitle: optionalText(300),
  incidentDatePrecision: z.enum(["", "day", "month", "year"]).transform((v) => (v === "" ? null : v)),
  incidentDate: z.string().trim().max(10),
  countyCode: z
    .string()
    .refine((v) => v === "" || (COUNTY_CODES as readonly string[]).includes(v), "Județ necunoscut.")
    .transform((v) => (v === "" ? null : v)),
  locality: optionalText(120),
  areaType: z.enum(["", "urban", "rural"]).transform((v) => (v === "" ? null : v)),
  victimCount: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= MAX_VICTIMS), `Între 1 și ${MAX_VICTIMS}, sau gol dacă nu se cunoaște.`)
    .transform((v) => (v === "" ? null : Number(v))),
  victimAges: z.array(
    z
      .string()
      .trim()
      .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= 120), "Vârstă între 0 și 120, sau gol.")
      .transform((v) => (v === "" ? null : Number(v))),
  ),
  perpetratorRelationship: z.enum(["", ...RELATIONSHIPS]).transform((v) => (v === "" ? null : v)),
  previousViolenceReported: triState,
  protectionOrderIssued: triState,
  previousThreatsDocumented: triState,
  classificationStatus: z.enum(CLASSIFICATION_STATUSES),
  internalNotes: optionalText(5000),
});

function str(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

function firstErrors(issues: z.core.$ZodIssue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const key = issue.path.length ? String(issue.path[0]) : "_form";
    errors[key] ??= issue.message;
  }
  return errors;
}

export type ParseResult<T> = { ok: true; data: T } | { ok: false; errors: FieldErrors };

export function parseCaseFields(formData: FormData, today: string): ParseResult<CaseFields> {
  const parsed = caseSchema.safeParse({
    displayTitle: str(formData, "displayTitle"),
    incidentDatePrecision: str(formData, "incidentDatePrecision"),
    incidentDate: str(formData, "incidentDate"),
    countyCode: str(formData, "countyCode"),
    locality: str(formData, "locality"),
    areaType: str(formData, "areaType"),
    victimCount: str(formData, "victimCount"),
    victimAges: formData.getAll("victimAge").map((v) => (typeof v === "string" ? v : "")),
    perpetratorRelationship: str(formData, "perpetratorRelationship"),
    previousViolenceReported: str(formData, "previousViolenceReported"),
    protectionOrderIssued: str(formData, "protectionOrderIssued"),
    previousThreatsDocumented: str(formData, "previousThreatsDocumented"),
    classificationStatus: str(formData, "classificationStatus"),
    internalNotes: str(formData, "internalNotes"),
  });
  if (!parsed.success) return { ok: false, errors: firstErrors(parsed.error.issues) };

  const d = parsed.data;
  const errors: FieldErrors = {};
  let incidentDate: string | null = null;
  if (d.incidentDatePrecision) {
    const error = partialDateError(d.incidentDate, d.incidentDatePrecision, today);
    if (error) errors.incidentDate = error;
    else incidentDate = d.incidentDate;
  }

  // Victims: one row per known victim; ages beyond the count are ignored.
  const victimAges = d.victimCount === null ? [] : Array.from({ length: d.victimCount }, (_, i) => d.victimAges[i] ?? null);
  if (Object.keys(errors).length) return { ok: false, errors };

  return {
    ok: true,
    data: {
      displayTitle: d.displayTitle,
      incidentDate,
      incidentDatePrecision: incidentDate ? d.incidentDatePrecision : null,
      countyCode: d.countyCode,
      locality: d.locality,
      areaType: d.areaType,
      victimCount: d.victimCount,
      victimAges,
      perpetratorRelationship: d.perpetratorRelationship,
      previousViolenceReported: d.previousViolenceReported,
      protectionOrderIssued: d.protectionOrderIssued,
      previousThreatsDocumented: d.previousThreatsDocumented,
      classificationStatus: d.classificationStatus,
      internalNotes: d.internalNotes,
    },
  };
}

export interface ArticleFields {
  url: string;
  title: string;
  publicationName: string;
  publishedOn: string;
}

const articleSchema = z.object({
  url: z.string(),
  title: z.string().trim().min(1, "Introduceți titlul original al articolului.").max(500, "Cel mult 500 de caractere."),
  publicationName: z.string().trim().min(1, "Introduceți numele publicației.").max(200, "Cel mult 200 de caractere."),
  publishedOn: z.string().trim(),
});

/** Parses article fields; `prefix` selects e.g. "article." inputs in a combined form. */
export function parseArticleFields(
  formData: FormData,
  { today, allowDemo, prefix = "" }: { today: string; allowDemo: boolean; prefix?: string },
): ParseResult<ArticleFields> {
  const parsed = articleSchema.safeParse({
    url: str(formData, `${prefix}url`),
    title: str(formData, `${prefix}title`),
    publicationName: str(formData, `${prefix}publicationName`),
    publishedOn: str(formData, `${prefix}publishedOn`),
  });
  const errors: FieldErrors = parsed.success ? {} : firstErrors(parsed.error.issues);
  const url = normalizeArticleUrl(str(formData, `${prefix}url`), { allowDemo });
  if (!url.ok) errors.url = url.error;
  const publishedOn = str(formData, `${prefix}publishedOn`).trim();
  const dateError = partialDateError(publishedOn, "day", today);
  if (dateError) errors.publishedOn = dateError === "Data incidentului nu poate fi în viitor." ? "Data publicării nu poate fi în viitor." : dateError;

  const prefixed: FieldErrors = {};
  for (const [k, v] of Object.entries(errors)) prefixed[`${prefix}${k}`] = v;
  if (!parsed.success || !url.ok || dateError) return { ok: false, errors: prefixed };
  return { ok: true, data: { url: url.url, title: parsed.data.title, publicationName: parsed.data.publicationName, publishedOn } };
}
