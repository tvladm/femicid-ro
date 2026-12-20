import { ageGroupOf, type AgeGroupKey } from "@/lib/classification/categories";
import type { CountyCode } from "@/lib/geography/counties";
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
  title: string;
  url: string;
  publicationName: string;
  publishedOn: string;
}

export interface PublicCase {
  id: string;
  /** Public title: editorial display title, otherwise the original headline. */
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
  countyCode: CountyCode | null;
  locality: string | null;
  areaType: AreaType | null;
  victimCount: number | null;
  /** One entry per documented victim ("unknown" when the age is not reported). */
  victimAgeGroups: AgeGroupKey[];
  relationship: PerpetratorRelationship | null;
  previousViolenceReported: boolean | null;
  protectionOrderIssued: boolean | null;
  previousThreatsDocumented: boolean | null;
  primarySource: PublicSource;
  otherSources: PublicSource[];
}

function toPublicSource(a: SourceArticle): PublicSource {
  return { title: a.title, url: a.url, publicationName: a.publicationName, publishedOn: a.publishedOn };
}

export function toPublicCase(c: Case): PublicCase {
  const primary = c.articles.find((a) => a.id === c.primaryArticleId);
  if (!primary) {
    throw new Error(`Case ${c.id} has no primary article ${c.primaryArticleId}`);
  }
  // Deduplicate secondary sources by URL so syndicated copies are not repeated.
  const seen = new Set<string>([primary.url]);
  const others: PublicSource[] = [];
  for (const a of c.articles) {
    if (a.id === primary.id || seen.has(a.url)) continue;
    seen.add(a.url);
    others.push(toPublicSource(a));
  }
  others.sort((a, b) => a.publishedOn.localeCompare(b.publishedOn));

  const referenceIsIncidentDate = c.incidentDate !== null;
  const referenceDate = c.incidentDate?.value ?? primary.publishedOn;

  return {
    id: c.id,
    title: c.displayTitle ?? primary.title,
    incidentDate: c.incidentDate,
    referenceDate,
    referenceIsIncidentDate,
    year: Number(referenceDate.slice(0, 4)),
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
    otherSources: others,
  };
}
