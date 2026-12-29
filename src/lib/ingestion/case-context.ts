import "server-only";
import type { Queryable } from "@/lib/db/pool";
import type { ReportContext } from "./anthropic";
import { readExtraction, type EvidenceField, type Extraction } from "./extraction";
import { compareSources } from "./source-ranking";

/**
 * What is stored about the articles of a case, for comparing cases: address,
 * headlines, the publisher's description, the analysis' explanation and its
 * verified quotes. Nothing here is public.
 */

/** Quotes that tell one incident from another. */
const TELLING_FIELDS: EvidenceField[] = ["incident_date", "locality", "victim_age", "perpetrator_relationship", "classification", "county"];
const MAX_QUOTES = 6;
const MAX_REASONS = 2;

export function tellingQuotes(extraction: Extraction): string[] {
  const quotes = TELLING_FIELDS.flatMap((f) => extraction.supporting_evidence.filter((e) => e.field === f).map((e) => e.quote));
  return [...new Set(quotes)].slice(0, MAX_QUOTES);
}

export interface CaseContext extends ReportContext {
  /** Publication date of the case's primary article (the one whose headline the case shows). */
  reportedOn: string | null;
  /** The case's articles: the primary one, then the most trusted publication first. */
  articles: { id: string; url: string; title: string; publishedOn: string | null; provisional: boolean }[];
}

/** The stored context of each case, keyed by case id. */
export async function caseContexts(db: Queryable, caseIds: string[]): Promise<Map<string, CaseContext>> {
  const out = new Map<string, CaseContext>();
  if (!caseIds.length) return out;
  const { rows } = await db.query<{
    case_id: string;
    id: string;
    is_primary: boolean;
    url: string;
    title: string;
    published_on: string | null;
    provisional: boolean | null;
    summary: string | null;
    extraction: unknown;
  }>(
    `select ca.case_id, a.id, c.primary_article_id is not distinct from a.id as is_primary, a.url, a.title, a.published_on::text as published_on,
            k.provisional_title as provisional, k.summary, k.extraction
       from femicid.case_articles ca
       join femicid.cases c on c.id = ca.case_id
       join femicid.articles a on a.id = ca.article_id
       left join femicid.candidate_articles k on k.url = a.url
      where ca.case_id = any($1::uuid[])`,
    [caseIds],
  );
  for (const [caseId, articles] of Map.groupBy(rows, (r) => r.case_id)) {
    const ranked = articles
      .map((r) => ({ ...r, publishedOn: r.published_on, provisional: Boolean(r.provisional), read: readExtraction(r.extraction) }))
      .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || compareSources(a, b));
    const analysed = ranked.flatMap((r) => (r.read ? [r.read] : [])).slice(0, MAX_REASONS);
    out.set(caseId, {
      url: ranked[0].url,
      articles: ranked.map(({ id, url, title, publishedOn, provisional }) => ({ id, url, title, publishedOn, provisional })),
      reportedOn: ranked[0].publishedOn,
      otherHeadlines: ranked.slice(1, 4).map((r) => r.title),
      summary: ranked.find((r) => r.summary)?.summary ?? null,
      reasons: analysed.map((e) => e.classification_reason),
      quotes: [...new Set(analysed.flatMap(tellingQuotes))].slice(0, MAX_QUOTES),
      text: null,
    });
  }
  return out;
}
