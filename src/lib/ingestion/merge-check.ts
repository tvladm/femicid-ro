import "server-only";
import { writeAudit } from "@/lib/admin/audit";
import { lockCaseIn, unmergeCaseIn } from "@/lib/admin/cases";
import { AdminError } from "@/lib/admin/errors";
import { actorLabel, AI_ACTOR } from "@/lib/auth/types";
import { withTransaction } from "@/lib/db/pool";
import { aiConfigured, compareIncident, type AnalysisContext } from "./analyze";
import type { IncidentSummary } from "./anthropic";
import { ArticleReader } from "./article-page";
import { daysApart, DISTANT_DAYS } from "./dedup";
import type { HostPolicy } from "./host-policy";
import { compareSources } from "./source-ranking";
import { truncate } from "./text";

/**
 * A second look at the merges the AI duplicate check made between cases whose
 * reports are months apart (31 December 2026: it had merged a killing of
 * November with a similar one of March in the same city, among many reports).
 * Such a merge is right only when the later article is about the earlier
 * killing (its trial, an anniversary), so the AI is asked about that pair
 * alone, with both articles. If they are different incidents, the case is
 * separated and returns to the site. Each merge gets one answer; the AI is not
 * asked while neither article can be read, and reading is tried again on
 * another day, READ_ATTEMPTS times at most.
 */

const READ_ATTEMPTS = 3;
const READING_MS = 40_000;
/** No comparison is started in the last part of the time given. */
const LAST_START_MS = 45_000;

export interface MergeCheckSummary {
  checked: number;
  separated: number;
  /** Neither article could be read: tried again on another day. */
  unread: number;
  left: number;
}

interface Side {
  title: string;
  county_code: string | null;
  incident_date: string | null;
  locality: string | null;
  perpetrator_relationship: string | null;
  ages: (number | null)[] | null;
  articles: { id: string; url: string; title: string; published_on: string }[];
}

const SIDE = (caseAlias: string, articles: string) => `jsonb_build_object(
  'county_code', ${caseAlias}.county_code, 'incident_date', ${caseAlias}.incident_date, 'locality', ${caseAlias}.locality,
  'perpetrator_relationship', ${caseAlias}.perpetrator_relationship,
  'ages', (select jsonb_agg(v.age order by v.position) from femicid.victims v where v.case_id = ${caseAlias}.id),
  'articles', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'url', a.url, 'title', a.title, 'published_on', a.published_on::text)), '[]'::jsonb)
                 from femicid.case_articles ca join femicid.articles a on a.id = ca.article_id where ca.case_id = kept.id and ${articles}))`;

/** Merges made by the AI and still without a second answer, with the articles of each side. */
async function mergesToCheck(ctx: AnalysisContext): Promise<{ id: string; keptId: string; merged: Side; kept: Side }[]> {
  const { rows } = await ctx.db.query<{ id: string; kept_id: string; merged: Side; kept: Side; taken: Record<string, unknown> | null }>(
    `with recursive last_merge as (
       select distinct on (l.case_id) l.case_id, l.id as log_id, l.details
         from femicid.audit_logs l where l.action = 'case.merged' order by l.case_id, l.id desc
     ), chain as (
       select c.id, c.merged_into_id as at, 0 as depth from femicid.cases c where c.workflow_status = 'merged'
       union all
       select ch.id, k.merged_into_id, ch.depth + 1 from chain ch join femicid.cases k on k.id = ch.at where k.merged_into_id is not null and ch.depth < 10
     ), received as (
       select l.case_id, x.article_id from femicid.audit_logs l, jsonb_array_elements_text(l.details->'movedArticles') x(article_id)
        where l.action = 'case.merge_received'
     )
     select c.id, kept.id as kept_id,
            ${SIDE("c", "m.details->'movedArticles' ? a.id::text")} as merged,
            ${SIDE("kept", "not exists (select 1 from received r where r.case_id = kept.id and r.article_id = a.id::text)")} as kept,
            (select jsonb_object_agg(x.key, x.value->'to') from femicid.audit_logs f, jsonb_each(f.details->'changes') x
              where f.case_id = kept.id and f.action = 'case.updated' and f.details->>'method' = 'ai_duplicate_check') as taken
       from femicid.cases c
       join last_merge m on m.case_id = c.id and m.details->>'method' = 'ai_duplicate_check'
       join chain ch on ch.id = c.id
       join femicid.cases kept on kept.id = ch.at and kept.workflow_status = 'published'
      -- Until 31 December 2026 a merge whose articles could not be read was "confirmed" with sameIncident false.
      where not exists (select 1 from femicid.audit_logs l where l.case_id = c.id and l.id > m.log_id
                           and l.action = 'case.merge_confirmed' and l.details->>'sameIncident' = 'true')
        and not exists (select 1 from femicid.audit_logs l where l.case_id = c.id and l.id > m.log_id
                           and l.action = 'case.merge_unread' and l.occurred_at > now() - interval '20 hours')
        and (select count(*) from femicid.audit_logs l where l.case_id = c.id and l.id > m.log_id and l.action = 'case.merge_unread') < $1
      order by c.id`,
    [READ_ATTEMPTS],
  );
  return rows.map((r) => ({ id: r.id, keptId: r.kept_id, merged: ranked(r.merged), kept: ranked(ownFacts(r.kept, r.taken ?? {})) }));
}

/** The kept case without the facts it took from the cases merged into it: they would make two killings look alike. */
function ownFacts(kept: Side, taken: Record<string, unknown>): Side {
  const own = <T,>(field: string, value: T | null): T | null => (value !== null && taken[field] === value ? null : value);
  return {
    ...kept,
    county_code: own("countyCode", kept.county_code),
    incident_date: own("incidentDate", kept.incident_date),
    locality: own("locality", kept.locality),
    perpetrator_relationship: own("perpetratorRelationship", kept.perpetrator_relationship),
  };
}

function ranked(side: Side): Side {
  const articles = side.articles.toSorted((a, b) => compareSources({ ...a, publishedOn: a.published_on }, { ...b, publishedOn: b.published_on }));
  return { ...side, articles, title: articles[0]?.title ?? "" };
}

type Dated = Pick<Side, "incident_date" | "articles">;

/** Days between two killings as far as known: from the stated dates when both cases have one, else from the first reports. */
export function mergeDistance(merged: Dated, kept: Dated): number {
  if (!merged.articles.length || !kept.articles.length) return 0;
  const first = (s: Dated) => s.articles.map((a) => a.published_on).sort()[0];
  return daysApart(merged.incident_date, kept.incident_date) ?? daysApart(first(merged), first(kept)) ?? 0;
}

export async function recheckDistantMerges(ctx: AnalysisContext & { policy: HostPolicy }, until: number): Promise<MergeCheckSummary | null> {
  if (!aiConfigured(ctx.settings) || ctx.aiPaused || Date.now() > until - LAST_START_MS) return null;
  const merges = (await mergesToCheck(ctx)).filter((m) => mergeDistance(m.merged, m.kept) > DISTANT_DAYS);
  if (!merges.length) return null;
  const summary: MergeCheckSummary = { checked: 0, separated: 0, unread: 0, left: 0 };
  const reader = new ArticleReader(ctx.policy);

  const summaryOf = async (id: string, side: Side): Promise<IncidentSummary> => {
    const source = side.articles[0];
    const text = await reader.read(source.url, Math.min(Date.now() + READING_MS, until));
    return {
      id,
      title: side.title,
      county: side.county_code,
      incidentDate: side.incident_date,
      locality: side.locality,
      ages: side.ages ?? [],
      relationship: side.perpetrator_relationship,
      reportedOn: source.published_on,
      context: { url: source.url, otherHeadlines: side.articles.slice(1, 4).map((a) => a.title), summary: null, reasons: [], quotes: [], text },
    };
  };

  for (const m of merges) {
    if (ctx.aiPaused || Date.now() > until - LAST_START_MS) break;
    const [report, record] = await Promise.all([summaryOf("report", m.merged), summaryOf("R1", m.kept)]);
    // Without the text of either article too little is known to undo a merge decided with them.
    const readable = Boolean(report.context?.text || record.context?.text);
    const answer = readable ? await compareIncident(ctx, null, report, [record]) : null;
    if (readable && !answer) continue;
    try {
      await withTransaction(async (db) => {
        const row = await lockCaseIn(db, m.id);
        if (!row || row.workflow_status !== "merged") return;
        if (answer && !answer.sameAs) {
          await unmergeCaseIn(db, AI_ACTOR, row, { method: "distant_merge_check", reason: truncate(answer.reason, 500) });
          summary.separated++;
          ctx.log("info", `Separat, este alt caz: „${m.merged.title.slice(0, 120)}” (fusese unit cu „${m.kept.title.slice(0, 120)}”).`);
        } else {
          await writeAudit(db, { userId: null, label: actorLabel(AI_ACTOR) }, {
            action: answer ? "case.merge_confirmed" : "case.merge_unread",
            entityType: "case",
            entityId: m.id,
            caseId: m.id,
            details: { into: m.keptId, method: "distant_merge_check", ...(answer ? { sameIncident: true, reason: truncate(answer.reason, 500) } : {}) },
          });
          if (answer) ctx.log("info", `Rămâne unit, același caz: „${m.merged.title.slice(0, 90)}”. ${answer.reason}`);
        }
        if (answer) summary.checked++;
        else summary.unread++;
      });
    } catch (error) {
      if (!(error instanceof AdminError)) throw error;
      ctx.log("warn", `Un caz unit greșit nu a putut fi separat: ${error.message}`);
    }
  }
  summary.left = merges.length - summary.checked - summary.unread;
  return summary;
}
