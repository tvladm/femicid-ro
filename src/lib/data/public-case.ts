import { ageGroupOf, type AgeGroupKey } from "@/lib/classification/categories";
import { headlineOf } from "@/lib/formatting/headline";
import type { CountryKey, RegionCode } from "@/lib/geography/countries";
import type { AreaType, Case, PartialDate, PerpetratorRelationship, SourceArticle } from "@/types/case";

/**
 * Client-safe projection of a case.
 *
 * Only fields that are explicitly public are copied. When the production
 * database adds private moderation fields (reviewer notes, candidate status,
 * etc.), they stay out of this type and never reach the browser.
 *
 * Victim ages are reduced to age groups here: exact ages never reach the
 * browser, and minors only ever appear as "Sub 18 ani".
 */

export interface PublicSource {
  url: string;
  publicationName: string;
  publishedOn: string;
}

export interface PublicCase {
  id: string;
  /**
   * Public title: the editorial display title, otherwise the original
   * headline. An editor replaces a headline that identifies someone, so the
   * original one is then not sent to the browser at all.
   */
  title: string;
  incidentDate: PartialDate | null;
  /**
   * Date used for period assignment and ordering: the incident date when
   * known, otherwise the primary article's publication date.
   */
  referenceDate: string;
  /** Whether `referenceDate` is the incident date (vs. a publication date). */
  referenceIsIncidentDate: boolean;
  year: number;
  country: CountryKey;
  countyCode: RegionCode | null;
  locality: string | null;
  areaType: AreaType | null;
  victimCount: number | null;
  /** One entry per documented victim ("unknown" when the age is not reported). */
  victimAgeGroups: AgeGroupKey[];
  relationship: PerpetratorRelationship | null;
  previousViolenceReported: boolean | null;
  protectionOrderIssued: boolean | null;
  previousThreatsDocumented: boolean | null;
  /**
   * The case's one public source (owner's choice, 25 December 2026): the
   * article of the most trusted publication. Other articles about the same
   * incident stay in the database for the editors and are not shown.
   */
  primarySource: PublicSource;
}

function toPublicSource(a: SourceArticle): PublicSource {
  return { url: a.url, publicationName: a.publicationName, publishedOn: a.publishedOn };
}

export function toPublicCase(c: Case): PublicCase {
  const primary = c.articles.find((a) => a.id === c.primaryArticleId);
  if (!primary) {
    throw new Error(`Case ${c.id} has no primary article ${c.primaryArticleId}`);
  }
  const referenceIsIncidentDate = c.incidentDate !== null;
  const referenceDate = c.incidentDate?.value ?? primary.publishedOn;

  return {
    id: c.id,
    title: c.displayTitle ?? headlineOf(primary),
    incidentDate: c.incidentDate,
    referenceDate,
    referenceIsIncidentDate,
    year: Number(referenceDate.slice(0, 4)),
    country: c.country,
    countyCode: c.countyCode,
    locality: c.locality,
    areaType: c.areaType,
    victimCount: c.victimCount,
    victimAgeGroups: c.victims.map((v) => ageGroupOf(v.age)),
    relationship: c.perpetratorRelationship,
    previousViolenceReported: c.previousViolenceReported,
    protectionOrderIssued: c.protectionOrderIssued,
    previousThreatsDocumented: c.previousThreatsDocumented,
    primarySource: toPublicSource(primary),
  };
}
