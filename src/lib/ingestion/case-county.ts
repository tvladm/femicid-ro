import "server-only";
import type pg from "pg";
import { lockCaseIn, setCountyIn } from "@/lib/admin/cases";
import { writeAudit } from "@/lib/admin/audit";
import { actorLabel, AI_ACTOR, type Actor } from "@/lib/auth/types";
import { getPool, withTransaction } from "@/lib/db/pool";
import { countyOfPlace } from "@/lib/geography/cities";
import type { CountyCode } from "@/lib/geography/counties";
import { countyOfReport, METHODOLOGY_VERSION, readExtraction } from "./extraction";

/**
 * The county of cases that have none. Many articles name only the city ("o
 * tânără din Buzău"); the county then follows from the city. Nothing is
 * guessed: a case stays without a county when its articles name no known city
 * or point to different counties.
 */

/**
 * Fills in the county of one case, inside a transaction, from what its articles
 * say. A county an administrator changed (also to "unknown") is left alone.
 */
export async function fillCaseCountyIn(db: pg.PoolClient, admin: Actor, caseId: string): Promise<{ county: CountyCode; publicChanged: boolean } | null> {
  const row = await lockCaseIn(db, caseId);
  if (!row || row.county_code || row.workflow_status === "merged") return null;
  const { rowCount: decided } = await db.query(
    "select 1 from femicid.audit_logs where case_id = $1 and action = 'case.updated' and actor_id is not null and details->'changes' ? 'countyCode' limit 1",
    [caseId],
  );
  if (decided) return null;
  const { rows: reports } = await db.query<{ title: string; extraction: unknown }>(
    `select a.title, k.extraction
       from femicid.case_articles ca
       join femicid.articles a on a.id = ca.article_id
       left join femicid.candidate_articles k on k.url = a.url
      where ca.case_id = $1`,
    [caseId],
  );
  const read = reports.map((r) => ({ title: r.title, facts: readExtraction(r.extraction) }));
  const found = read.map((r) => countyOfReport(r.facts, r.title));
  // The case's own locality counts when it does not come from a report judged above.
  if (!read.some((r) => r.facts?.locality)) found.push(countyOfPlace(row.locality, row.area_type));
  const counties = new Set(found.filter((c): c is CountyCode => c !== null));
  if (counties.size !== 1) return null;
  const [county] = counties;
  const { publicChanged } = await setCountyIn(db, admin, row, county, { method: "county_from_place" });
  return { county, publicChanged };
}

/**
 * One pass over the published cases without a county, once per methodology
 * version (later reports are handled as they arrive). Null when already done.
 */
export async function fillMissingCounties(until: number): Promise<{ filled: number; left: number } | null> {
  const pool = getPool();
  const { rowCount: done } = await pool.query("select 1 from femicid.audit_logs where action = 'counties.filled' and details->>'methodology' = $1 limit 1", [
    METHODOLOGY_VERSION,
  ]);
  if (done) return null;
  const { rows } = await pool.query<{ id: string }>("select id from femicid.cases where workflow_status = 'published' and county_code is null order by id");
  let filled = 0;
  let checked = 0;
  for (const { id } of rows) {
    if (Date.now() > until) break;
    // A case that cannot be changed must not stop the run that collects the news.
    const done = await withTransaction((db) => fillCaseCountyIn(db, AI_ACTOR, id)).catch((error) => {
      console.error(error);
      return null;
    });
    if (done) filled++;
    checked++;
  }
  const left = rows.length - filled;
  // Stopped by the time limit: the next run continues with the cases still without a county.
  if (checked === rows.length) {
    await writeAudit(pool, { userId: null, label: actorLabel(AI_ACTOR) }, {
      action: "counties.filled",
      entityType: "settings",
      entityId: null,
      caseId: null,
      details: { methodology: METHODOLOGY_VERSION, filled, left },
    });
  }
  return { filled, left };
}

/**
 * A case separated from another one returns as it was when they were merged,
 * often from before the pass above, which is not repeated for it: without its
 * county it would be counted on the site but missing from the map. Runs after
 * every look at the merges; few cases, no AI.
 */
export async function fillSeparatedCounties(): Promise<number> {
  const { rows } = await getPool().query<{ id: string }>(
    `select c.id from femicid.cases c
      where c.workflow_status = 'published' and c.county_code is null
        and exists (select 1 from femicid.audit_logs l where l.case_id = c.id and l.action = 'case.unmerged')
      order by c.id`,
  );
  let filled = 0;
  for (const { id } of rows) {
    const done = await withTransaction((db) => fillCaseCountyIn(db, AI_ACTOR, id)).catch((error) => {
      console.error(error);
      return null;
    });
    if (done) filled++;
  }
  return filled;
}
