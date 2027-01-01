import { isCountyCode, type CountyCode } from "@/lib/geography/counties";
import { todayInBucharest } from "@/lib/formatting/dates";
import type {
  AreaType,
  Case,
  CoverageGap,
  DatePrecision,
  PartialDate,
  PerpetratorRelationship,
  SourceArticle,
} from "@/types/case";

/**
 * Pure conversion from database rows (femicid.public_* views) to the shared
 * `Case` model. Kept free of I/O so it can be unit-tested.
 */

export interface PublicCaseRow {
  id: string;
  incident_date: string | null;
  incident_date_precision: DatePrecision | null;
  county_code: string | null;
  locality: string | null;
  area_type: AreaType | null;
  victim_count: number | null;
  perpetrator_relationship: PerpetratorRelationship | null;
  previous_violence_reported: boolean | null;
  protection_order_issued: boolean | null;
  previous_threats_documented: boolean | null;
  display_title: string | null;
  primary_article_id: string;
}

export interface PublicVictimRow {
  case_id: string;
  position: number;
  age: number | null;
}

export interface PublicArticleRow {
  case_id: string;
  article_id: string;
  url: string;
  title: string;
  publication_name: string;
  published_on: string;
}

export interface CoverageGapRow {
  year: number;
  county_code: string;
}

export function toPartialDate(value: string | null, precision: DatePrecision | null): PartialDate | null {
  if (value === null || precision === null) return null;
  return { value, precision };
}

function toCountyCode(code: string | null): CountyCode | null {
  if (code === null) return null;
  if (!isCountyCode(code)) throw new Error(`Unknown county code in database: ${code}`);
  return code;
}

export function rowsToCases(
  caseRows: PublicCaseRow[],
  victimRows: PublicVictimRow[],
  articleRows: PublicArticleRow[],
): Case[] {
  const victimsByCase = new Map<string, PublicVictimRow[]>();
  for (const v of victimRows) {
    const list = victimsByCase.get(v.case_id) ?? [];
    list.push(v);
    victimsByCase.set(v.case_id, list);
  }
  const articlesByCase = new Map<string, SourceArticle[]>();
  for (const a of articleRows) {
    const list = articlesByCase.get(a.case_id) ?? [];
    list.push({
      id: a.article_id,
      title: a.title,
      url: a.url,
      publicationName: a.publication_name,
      publishedOn: a.published_on,
    });
    articlesByCase.set(a.case_id, list);
  }

  return caseRows.map((row) => {
    const victims = (victimsByCase.get(row.id) ?? [])
      .sort((a, b) => a.position - b.position)
      .map((v) => ({ age: v.age }));
    const articles = (articlesByCase.get(row.id) ?? []).sort(
      (a, b) => a.publishedOn.localeCompare(b.publishedOn) || a.id.localeCompare(b.id),
    );
    return {
      id: row.id,
      incidentDate: toPartialDate(row.incident_date, row.incident_date_precision),
      // The database knows only the counties of Romania so far (TASKS.md).
      country: "ro",
      countyCode: toCountyCode(row.county_code),
      locality: row.locality,
      areaType: row.area_type,
      victimCount: row.victim_count,
      victims,
      perpetratorRelationship: row.perpetrator_relationship,
      previousViolenceReported: row.previous_violence_reported,
      protectionOrderIssued: row.protection_order_issued,
      previousThreatsDocumented: row.previous_threats_documented,
      displayTitle: row.display_title,
      articles,
      primaryArticleId: row.primary_article_id,
    };
  });
}

export function rowsToCoverageGaps(rows: CoverageGapRow[]): CoverageGap[] {
  const byYear = new Map<number, CountyCode[]>();
  for (const r of rows) {
    const code = toCountyCode(r.county_code);
    if (!code) continue;
    const list = byYear.get(r.year) ?? [];
    list.push(code);
    byYear.set(r.year, list);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, countyCodes]) => ({ year, countyCodes: countyCodes.sort() }));
}

/** Calendar date (Europe/Bucharest) of the last public change, if any. */
export function lastUpdatedFrom(changedAt: Date | null): string | null {
  return changedAt ? todayInBucharest(changedAt) : null;
}
