/**
 * Imports the fictional demonstration dataset (src/data/demo/dataset.json)
 * into PostgreSQL, for local development and end-to-end tests.
 *
 *   npm run db:import-demo
 *
 * Safety rules:
 * - Refuses to run unless the database is empty or already marked as a demo
 *   dataset (femicid.dataset_settings.kind = 'demo'). It never mixes fictional
 *   and real cases.
 * - Marks the database kind = 'demo', so the site refuses to show it unless
 *   FEMICID_DATA_SOURCE=database-demo (which labels every page as a demo).
 * - Replaces earlier demo cases; the append-only audit log keeps a record.
 *
 * Uses DATABASE_URL (the application role is sufficient).
 */
import { readFileSync } from "node:fs";
import pg from "pg";
import { databaseSsl } from "../src/lib/db/ssl.ts";

interface DemoArticle { id: string; title: string; url: string; publicationName: string; publishedOn: string }
interface DemoCase {
  id: string;
  incidentDate: { value: string; precision: string } | null;
  countyCode: string | null;
  locality: string | null;
  areaType: string | null;
  victimCount: number | null;
  victims: { age: number | null }[];
  perpetratorRelationship: string | null;
  previousViolenceReported: boolean | null;
  protectionOrderIssued: boolean | null;
  previousThreatsDocumented: boolean | null;
  displayTitle: string | null;
  articles: DemoArticle[];
  primaryArticleId: string;
}
interface DemoDataset {
  meta: { kind: string; lastUpdated: string | null; coverageStart: string; coverageGaps: { year: number; countyCodes: string[] }[] };
  cases: DemoCase[];
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const dataset = JSON.parse(
  readFileSync(new URL("../src/data/demo/dataset.json", import.meta.url), "utf8"),
) as DemoDataset;
if (dataset.meta.kind !== "demo") throw new Error("Refusing to import: dataset.json is not marked as demo data.");

const client = new pg.Client({ connectionString: url, ssl: databaseSsl(url), application_name: "femicid-ro-demo-import" });
await client.connect();
try {
  await client.query("begin");
  const settings = await client.query<{ kind: string }>("select kind from femicid.dataset_settings for update");
  const { rows: [{ count }] } = await client.query<{ count: string }>("select count(*) from femicid.cases");
  if (settings.rows[0]?.kind !== "demo" && Number(count) > 0) {
    throw new Error(
      `Refusing to import: the database is marked "${settings.rows[0]?.kind}" and already holds ${count} cases.`,
    );
  }

  // Remove earlier demo content (only reachable when kind = 'demo' or empty).
  await client.query("update femicid.cases set merged_into_id = null, workflow_status = 'draft', primary_article_id = null");
  await client.query("delete from femicid.cases");
  await client.query("delete from femicid.articles");
  await client.query("delete from femicid.coverage_gaps");

  for (const c of dataset.cases) {
    const primary = c.articles.find((a) => a.id === c.primaryArticleId);
    if (!primary) throw new Error(`Demo case ${c.id} has no primary article`);
    const { rows: [{ id: caseId }] } = await client.query<{ id: string }>(
      `insert into femicid.cases (
         workflow_status, classification_status, incident_date, incident_date_precision, county_code,
         locality, area_type, victim_count, perpetrator_relationship, previous_violence_reported,
         protection_order_issued, previous_threats_documented, display_title, published_at, internal_notes)
       values ('draft', 'meets_criteria', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
               ($12::date)::timestamp at time zone 'Europe/Bucharest', $13)
       returning id`,
      [
        c.incidentDate?.value ?? null, c.incidentDate?.precision ?? null, c.countyCode, c.locality, c.areaType,
        c.victimCount, c.perpetratorRelationship, c.previousViolenceReported, c.protectionOrderIssued,
        c.previousThreatsDocumented, c.displayTitle, primary.publishedOn, `Caz demonstrativ importat (${c.id}).`,
      ],
    );
    for (const [i, v] of c.victims.entries()) {
      await client.query("insert into femicid.victims (case_id, position, age) values ($1, $2, $3)", [caseId, i + 1, v.age]);
    }
    let primaryId: string | null = null;
    for (const a of c.articles) {
      const { rows: [{ id: articleId }] } = await client.query<{ id: string }>(
        `insert into femicid.articles (url, title, publication_name, published_on) values ($1, $2, $3, $4) returning id`,
        [a.url, a.title, a.publicationName, a.publishedOn],
      );
      await client.query("insert into femicid.case_articles (case_id, article_id) values ($1, $2)", [caseId, articleId]);
      if (a.id === c.primaryArticleId) primaryId = articleId;
    }
    await client.query(
      "update femicid.cases set primary_article_id = $2, workflow_status = 'published' where id = $1",
      [caseId, primaryId],
    );
  }

  for (const gap of dataset.meta.coverageGaps) {
    for (const code of gap.countyCodes) {
      await client.query("insert into femicid.coverage_gaps (year, county_code) values ($1, $2)", [gap.year, code]);
    }
  }
  await client.query(
    `update femicid.dataset_settings
        set kind = 'demo', coverage_start = $1,
            public_data_changed_at = coalesce(($2::date)::timestamp at time zone 'Europe/Bucharest', now())`,
    [dataset.meta.coverageStart, dataset.meta.lastUpdated],
  );
  await client.query(
    `insert into femicid.audit_logs (actor_label, action, entity_type, details)
     values ('Sistem (import demonstrativ)', 'dataset.demo_imported', 'settings', $1)`,
    [JSON.stringify({ cases: dataset.cases.length })],
  );
  await client.query("commit");
  console.log(`Imported ${dataset.cases.length} fictional demonstration cases. The database is marked as a demo dataset.`);
} catch (error) {
  await client.query("rollback");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}
