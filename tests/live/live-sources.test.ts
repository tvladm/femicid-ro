import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { createAdministrator, createTestDatabase, type TestDatabase } from "../integration/db";

/**
 * Runs the real pipeline against real sites, in a throwaway database:
 * catalogue import (detection), monitoring, a short backfill, fetching,
 * analysis and grouping. Prints a report and writes
 * test-results/live-report.json (metadata and extracted facts only, never
 * article text). Nothing is published.
 *
 *   FEMICID_LIVE_SOURCES=gdelt-romania,digi24,hotnews npm run test:live
 *   FEMICID_LIVE_BACKFILL_DAYS=7 (default)  FEMICID_LIVE_MAX_FETCHES=20 (default)
 */

let db: TestDatabase;
let admin: AdminUser;
let pool: typeof import("@/lib/db/pool");

const keys = (process.env.FEMICID_LIVE_SOURCES ?? "gdelt-romania,digi24,hotnews,stirileprotv,adevarul,libertatea")
  .split(",")
  .map((k) => k.trim())
  .filter(Boolean);
const backfillDays = Number(process.env.FEMICID_LIVE_BACKFILL_DAYS ?? 7);
const maxFetches = Number(process.env.FEMICID_LIVE_MAX_FETCHES ?? 20);

beforeAll(async () => {
  db = await createTestDatabase();
  Object.assign(process.env, { DATABASE_URL: db.appUrl, FEMICID_DATA_SOURCE: "database-demo", FEMICID_SYNC_MAX_SECONDS: "600" });
  delete process.env.FEMICID_TEST_FETCH_HOSTS;
  await db.admin.query(
    "update femicid.ingestion_settings set min_host_interval_seconds = 10, max_fetches_per_run = $1, max_backfill_steps_per_run = 30",
    [maxFetches],
  );
  pool = await import("@/lib/db/pool");
  admin = await createAdministrator(db, "admin");
});

afterAll(async () => {
  await pool?.getPool().end();
  await db?.drop();
});

it("collects real articles end to end", async () => {
  const setup = await import("@/lib/ingestion/source-setup");
  const sources = await import("@/lib/ingestion/sources");
  const backfill = await import("@/lib/ingestion/backfill");
  const pipeline = await import("@/lib/ingestion/pipeline");

  const imported = await setup.importCatalogue(admin, keys, 10 * 60_000);
  console.log("\n== Detection");
  for (const r of imported.results) {
    console.log(`- ${r.name}: ${r.created} source(s)${r.error ? ` — ${r.error}` : ""}`);
    for (const f of r.report?.feeds ?? []) console.log(`    feed ${f.url} (${f.items} items, ${f.relevant} relevant now)`);
    for (const s of r.report?.sitemaps ?? []) console.log(`    sitemap ${s.url} (${s.kind})`);
    for (const p of r.report?.problems ?? []) console.log(`    ! ${p}`);
  }
  const enabled = await sources.enableSources(admin, "all");
  console.log(`Enabled ${enabled} source(s) for this throwaway test database only.`);

  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - backfillDays * 86_400_000).toISOString().slice(0, 10);
  const jobs = await backfill.createBackfillJobs(admin, { sourceIds: "all", fromDate: from, toDate: today, maxSteps: 30 }, today).catch((e: Error) => {
    console.log(`Backfill not started: ${e.message}`);
    return null;
  });
  if (jobs) console.log(`Backfill jobs (${from} – ${today}): ${jobs.created}`);

  const runs = [];
  for (let i = 0; i < 2; i++) runs.push(await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId }));
  console.log("\n== Runs");
  for (const r of runs) console.log(`- ${r.status}: ${r.message} sources ${r.sourcesChecked}, seen ${r.itemsSeen}, new ${r.candidatesCreated}, analysed ${r.candidatesAnalyzed}, failures ${r.failures}`);

  const { rows: log } = await db.admin.query("select log from femicid.ingestion_runs order by started_at");
  for (const l of log.flatMap((r) => r.log as { level: string; message: string }[]).filter((l) => l.level !== "info")) console.log(`  ${l.level}: ${l.message}`);

  const { rows: candidates } = await db.admin.query(
    `select c.title, c.url, c.origin, c.status, c.fetch_status, c.published_on::text as published_on, c.incident_group,
            c.extraction->>'classification' as classification, c.extraction->>'county' as county,
            c.extraction->>'incident_date' as incident_date, c.extraction->>'perpetrator_relationship' as relationship, s.name as source
       from femicid.candidate_articles c left join femicid.news_sources s on s.id = c.source_id
      order by c.status, c.discovered_at`,
  );
  console.log(`\n== Candidates (${candidates.length})`);
  for (const c of candidates) {
    console.log(`- [${c.status}/${c.fetch_status ?? "-"}] ${c.title}\n    ${c.url}\n    ${c.source} · ${c.origin} · published ${c.published_on ?? "?"} · ${c.classification ?? "-"} · county ${c.county ?? "?"} · date ${c.incident_date ?? "?"} · ${c.relationship ?? "-"}${c.incident_group ? " · grouped" : ""}`);
  }
  const { rows: jobRows } = await db.admin.query("select s.name, j.status, j.steps, j.items_seen, j.candidates_created, j.last_error from femicid.backfill_jobs j join femicid.news_sources s on s.id = j.source_id");
  console.log("\n== Backfill");
  for (const j of jobRows) console.log(`- ${j.name}: ${j.status}, ${j.steps} steps, ${j.items_seen} seen, ${j.candidates_created} kept${j.last_error ? ` — ${j.last_error}` : ""}`);

  mkdirSync("test-results", { recursive: true });
  writeFileSync(
    "test-results/live-report.json",
    JSON.stringify({ at: new Date().toISOString(), keys, detection: imported.results.map(({ report, ...r }) => ({ ...r, feeds: report?.feeds, sitemaps: report?.sitemaps, problems: report?.problems })), runs, jobs: jobRows, candidates }, null, 2),
  );
  expect(imported.results.length).toBeGreaterThan(0);
});
