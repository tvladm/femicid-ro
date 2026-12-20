import type { CountyCode } from "@/lib/geography/counties";
import type { Case, PartialDate, SourceArticle } from "@/types/case";

/**
 * Client-safe projection of a case.
 *
 * Only fields that are explicitly public are copied. When the production
 * database adds private moderation fields (reviewer notes, candidate status,
 * etc.), they stay out of this type and never reach the browser.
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
  victimCount: number | null;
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
    victimCount: c.victimCount,
    primarySource: toPublicSource(primary),
    otherSources: others,
  };
}
