import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

/**
 * The county of cases whose articles name only a city, against a throwaway
 * database. No AI provider is configured, so nothing here can call one. Every
 * case, headline and publication is fictional.
 */

let db: TestDatabase;
let admin: AdminUser;
let pipeline: typeof import("@/lib/ingestion/pipeline");
let review: typeof import("@/lib/ingestion/incident-review");
let cases: typeof import("@/lib/admin/cases");
let pool: typeof import("@/lib/db/pool");

beforeAll(async () => {
  db = await createTestDatabase();
  Object.assign(process.env, { DATABASE_URL: db.appUrl, FEMICID_DATA_SOURCE: "database-demo", FEMICID_AI_PROVIDER: "" });
  pipeline = await import("@/lib/ingestion/pipeline");
  review = await import("@/lib/ingestion/incident-review");
  cases = await import("@/lib/admin/cases");
  pool = await import("@/lib/db/pool");
  admin = await createAdministrator(db, "admin");
}, 60_000);

afterAll(async () => {
  await pool?.getPool().end();
  await db?.drop();
});

const extraction = (over: Record<string, unknown>) =>
  JSON.stringify({
    is_candidate: true, classification: "possible_femicide", incident_type: "completed_homicide", report_type: "new_incident", multiple_incidents: false,
    incident_date: null, incident_date_precision: null, county: null, locality: null, area_type: null, victim_count: 1, victims: [],
    perpetrator_relationship: null, previous_domestic_violence: null, previous_protection_order: null, previous_threats: null,
    classification_reason: "Text de test.", supporting_evidence: [], contradictions: [], requires_human_review: true, unsupported_fields: [], notes: [], ...over,
  });

let n = 0;
/** A published case with one analysed article for each report given. */
async function publishedCase(reports: { title: string; facts?: Record<string, unknown> }[], county: string | null = null): Promise<string> {
  await db.admin.query("begin");
  const ids: string[] = [];
  const urls = reports.map(() => `https://stiri.fictiv.test/judet-${++n}`);
  for (const [i, r] of reports.entries()) {
    const { rows } = await db.admin.query("insert into femicid.articles (url, title, publication_name, published_on) values ($1, $2, 'Publicație fictivă', '2026-12-26') returning id", [urls[i], r.title]);
    ids.push(rows[0].id);
  }
  const { rows } = await db.admin.query(
    `insert into femicid.cases (workflow_status, classification_status, primary_article_id, county_code, victim_count, published_at)
     values ('published', 'meets_criteria', $1, $2, 1, now()) returning id`,
    [ids[0], county],
  );
  for (const [i, r] of reports.entries()) {
    await db.admin.query("insert into femicid.case_articles (case_id, article_id) values ($1, $2)", [rows[0].id, ids[i]]);
    await db.admin.query(
      `insert into femicid.candidate_articles (origin, url, title, status, case_id, published_on, extraction, extraction_method)
       values ('feed', $1, $2, 'approved', $3, '2026-12-26', $4, 'anthropic')`,
      [urls[i], r.title, rows[0].id, extraction(r.facts ?? {})],
    );
  }
  await db.admin.query("commit");
  return rows[0].id;
}

const countyOf = async (id: string) => (await db.admin.query("select county_code from femicid.cases where id = $1", [id])).rows[0].county_code;
const runLog = async (id: string | null) => JSON.stringify((await db.admin.query("select log from femicid.ingestion_runs where id = $1", [id])).rows[0].log);

describe("county of cases whose articles name only a city", () => {
  it("is filled in on published cases by an ordinary run, once, without the AI", async () => {
    const city = await publishedCase([{ title: "Femeie ucisă de partener (fictiv)", facts: { locality: "Buzău" } }]);
    const headline = await publishedCase([{ title: "Femicid fictiv de Crăciun la Buzău" }, { title: "Alt titlu fictiv" }]);
    const village = await publishedCase([{ title: "Femeie ucisă de soț în comuna Călărași (fictiv)", facts: { locality: "Călărași" } }]);
    const conflict = await publishedCase([{ title: "Titlu fictiv 1", facts: { locality: "Iași" } }, { title: "Titlu fictiv 2", facts: { locality: "Vaslui" } }]);
    const known = await publishedCase([{ title: "Titlu fictiv 3", facts: { locality: "Iași" } }], "SV");
    // An administrator removed the county on purpose.
    const decided = await publishedCase([{ title: "Titlu fictiv 4", facts: { locality: "Iași" } }]);
    await db.admin.query(
      `insert into femicid.audit_logs (actor_id, actor_label, action, entity_type, entity_id, case_id, details)
       values ($1, 'Admin de test', 'case.updated', 'case', $2::text, $2::uuid, '{"changes": {"countyCode": {"from": "IS", "to": null}}}')`,
      [admin.userId, decided],
    );
    const changedAt = async () => (await db.admin.query("select public_data_changed_at as at from femicid.dataset_settings")).rows[0].at;
    const before = await changedAt();

    const first = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId });
    expect(first).toMatchObject({ status: "succeeded", aiCalls: 0 });
    expect(await Promise.all([city, headline, village, conflict, known, decided].map(countyOf))).toEqual(["BZ", "BZ", null, null, "SV", null]);
    expect(await runLog(first.runId)).toContain("Județ completat din orașul numit în articole: 2 cazuri. Rămase fără județ: 3.");
    expect(await changedAt()).not.toEqual(before);
    const { rows: audit } = await db.admin.query("select actor_id, actor_label, details from femicid.audit_logs where case_id = $1", [city]);
    expect(audit).toEqual([
      { actor_id: null, actor_label: "Analiza AI (automat)", details: { changes: { countyCode: { from: null, to: "BZ" } }, whilePublished: true, method: "county_from_place" } },
    ]);

    // The filters in Admin → Cazuri.
    const list = async (county: string) => (await cases.listCases({ status: "active", county, q: null, page: 1 })).items.map((c) => c.id).sort();
    expect(await list("BZ")).toEqual([city, headline].sort());
    expect(await list(cases.NO_COUNTY)).toEqual([village, conflict, decided].sort());

    // Admin → Articole shows the county of the case when the article itself has none.
    const { listCandidates } = await import("@/lib/ingestion/queries");
    const articles = (await listCandidates("all", 1, "Femicid fictiv de Crăciun")).items;
    expect(articles.map((a) => a.countyCode)).toEqual(["BZ"]);

    // Done for this methodology version: later runs do not go through the cases again.
    const second = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId });
    expect(await runLog(second.runId)).not.toContain("Județ completat");
  }, 60_000);

  it("is filled in when a later report added to the case names the city", async () => {
    const caseId = await publishedCase([{ title: "Femeie fictivă găsită fără viață - Publicație fictivă" }]);
    const { rows } = await db.admin.query(
      `insert into femicid.candidate_articles (origin, url, title, status, published_on, extraction, extraction_method, suggested_case_id)
       values ('feed', 'https://ziar.fictiv.test/articol-ulterior', 'Articol fictiv ulterior', 'pending_review', '2026-12-27', $1, 'anthropic', $2) returning id`,
      [extraction({ locality: "municipiul Bârlad" }), caseId],
    );
    const view = await review.getIncident(rows[0].id);
    expect(view!.suggestedCase).toEqual({ id: caseId, title: "Femeie fictivă găsită fără viață", status: "published" });
    const result = await review.associateIncident(admin, rows[0].id, view!.token, caseId);
    expect(result).toMatchObject({ caseId, attached: 1, publicChanged: true });
    expect(await countyOf(caseId)).toBe("VS");
  }, 60_000);
});
