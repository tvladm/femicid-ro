import type { CountryKey, RegionCode } from "@/lib/geography/countries";

/**
 * Core case data model.
 *
 * Mirrors the planned PostgreSQL schema (see ARCHITECTURE.md) closely enough
 * that the demonstration dataset can be swapped for a database-backed
 * repository without changing UI components.
 *
 * Conventions:
 * - Unknown information is always `null` — never an empty string, 0 or false.
 * - Dates are ISO calendar strings in Europe/Bucharest local time
 *   ("2026-12-14", "2026-12" or "2026" depending on precision).
 * - Internal identifiers are never shown publicly as case titles.
 */

export type DatePrecision = "day" | "month" | "year";

export interface PartialDate {
  /** "YYYY-MM-DD", "YYYY-MM" or "YYYY", matching `precision`. */
  value: string;
  precision: DatePrecision;
}

export type PerpetratorRelationship =
  | "husband"
  | "former_husband"
  | "partner"
  | "former_partner"
  | "family_member"
  | "acquaintance"
  | "stranger";

export type AreaType = "urban" | "rural";

export interface Victim {
  /** Age in years at the time of the incident, if reported. */
  age: number | null;
}

export interface SourceArticle {
  id: string;
  /** Original headline as published. */
  title: string;
  /** Canonical URL of the original article. */
  url: string;
  publicationName: string;
  /** Publication date of the article ("YYYY-MM-DD"). */
  publishedOn: string;
}

export interface Case {
  /** Internal identifier (UUID in production). Never used as a public title. */
  id: string;
  /** Incident date when reported; `null` when unknown. */
  incidentDate: PartialDate | null;
  country: CountryKey;
  /** County of Romania or district of the Republic of Moldova; `null` when the sources do not say. */
  countyCode: RegionCode | null;
  locality: string | null;
  areaType: AreaType | null;
  /** Number of victims, when known. */
  victimCount: number | null;
  victims: Victim[];
  perpetratorRelationship: PerpetratorRelationship | null;
  /**
   * Whether sources report domestic violence against the victim before the
   * incident. `null` = not reported either way (never read as "no").
   */
  previousViolenceReported: boolean | null;
  /** Whether a protection order had been issued before the incident. `null` = unknown. */
  protectionOrderIssued: boolean | null;
  /** Whether sources document prior threats against the victim. `null` = unknown. */
  previousThreatsDocumented: boolean | null;
  /**
   * Editorial override of the public title, used when the original headline
   * contains sensitive identifying details or sensational language.
   */
  displayTitle: string | null;
  /** All source articles. Must contain `primaryArticleId`. */
  articles: SourceArticle[];
  primaryArticleId: string;
}

export interface CoverageGap {
  year: number;
  countyCodes: RegionCode[];
}

export interface DatasetMeta {
  /** "demo" datasets are fictional and must always be labelled as such. */
  kind: "demo" | "production";
  /** Last time the dataset was updated ("YYYY-MM-DD"), if known. */
  lastUpdated: string | null;
  /** First date covered by systematic monitoring ("YYYY-MM-DD"). */
  coverageStart: string;
  /** Counties without systematic monitoring coverage for a given year. */
  coverageGaps: CoverageGap[];
}

export interface Dataset {
  meta: DatasetMeta;
  cases: Case[];
}
