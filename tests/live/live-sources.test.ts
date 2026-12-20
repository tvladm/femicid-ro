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
 *
 * FEMICID_LIVE_PUBLIC_LOG=1 (used by the public GitHub workflow) prints and
 * writes only what may be public: per-site detection, run counters, warnings
 * with article addresses reduced to the site, and counts. Headlines and
 * article links of unreviewed candidates are never printed in that mode.
 * test-results/live-summary.md always holds the public-safe summary.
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
const publicLog = Boolean(process.env.FEMICID_LIVE_PUBLIC_LOG);

/** "https://www.example.ro/a/b?c" → "www.example.ro/…" */
export function redactUrls(text: string): string {
  return text.replace(/https?:\/\/([^/\s]+)\S*/g, "$1/…");
}

function countBy<T>(rows: T[], key: (row: T) => string | null | undefined): string {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const k = key(r) ?? "necunoscut";
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ") || "—";
}

beforeAll(async () => {
  db = await createTestDatabase();
  Object.assign(process.env, { DATABASE_URL: db.appUrl, FEMICID_DATA_SOURCE: "database-demo", FEMICID_SYNC_MAX_SECONDS: "600" });
  delete process.env.FEMICID_TEST_FETCH_HOSTS;
  // Machines whose outbound traffic must use a proxy (e.g. cloud sandboxes).
  const envProxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  if (!process.env.FEMICID_FETCH_PROXY && envProxy?.startsWith("http://")) process.env.FEMICID_FETCH_PROXY = envProxy;
  if (process.env.FEMICID_FETCH_PROXY) console.log("Requests go through the configured egress proxy (FEMICID_FETCH_PROXY).");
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

  const summary: string[] = [];
  const out = (line: string) => {
    console.log(line);
    summary.push(line);
  };

  const imported = await setup.importCatalogue(admin, keys, 10 * 60_000);
  out("## Detection");
  for (const r of imported.results) {
    out(`- ${r.name}: ${r.created} source(s)${r.error ? ` — ${redactUrls(r.error)}` : ""}`);
    for (const f of r.report?.feeds ?? []) out(`  - feed ${f.url} (${f.items} items, ${f.relevant} relevant now)`);
    for (const m of r.report?.sitemaps ?? []) out(`  - sitemap ${m.url} (${m.kind})`);
    for (const p of r.report?.problems ?? []) out(`  - problem: ${redactUrls(p)}`);
  }
  const enabled = await sources.enableSources(admin, "all");
  out(`\nEnabled ${enabled} source(s), in this throwaway test database only.`);

  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - backfillDays * 86_400_000).toISOString().slice(0, 10);
  const jobs = await backfill.createBackfillJobs(admin, { sourceIds: "all", fromDate: from, toDate: today, maxSteps: 30 }, today).catch((e: Error) => {
    out(`Backfill not started: ${redactUrls(e.message)}`);
    return null;
  });
  if (jobs) out(`Backfill jobs (${from} – ${today}): ${jobs.created}`);

  const runs = [];
  for (let i = 0; i < 2; i++) runs.push(await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId }));
  out("\n## Runs");
  for (const r of runs) out(`- ${r.status}: sources ${r.sourcesChecked}, seen ${r.itemsSeen}, new ${r.candidatesCreated}, analysed ${r.candidatesAnalyzed}, failures ${r.failures}`);

  const { rows: log } = await db.admin.query("select log from femicid.ingestion_runs order by started_at");
  const warnings = log.flatMap((r) => r.log as { level: string; message: string }[]).filter((l) => l.level !== "info");
  out(`\n## Warnings (${warnings.length})`);
  for (const l of warnings.slice(0, 60)) out(`- ${l.level}: ${redactUrls(l.message)}`);
  if (warnings.length > 60) out(`- … ${warnings.length - 60} more`);

  const { rows: candidates } = await db.admin.query(
    `select c.title, c.url, c.origin, c.status, c.fetch_status, c.published_on::text as published_on, c.incident_group,
            c.extraction->>'classification' as classification, c.extraction->>'county' as county,
            c.extraction->>'incident_date' as incident_date, c.extraction->>'perpetrator_relationship' as relationship, s.name as source
       from femicid.candidate_articles c left join femicid.news_sources s on s.id = c.source_id
      order by c.status, c.discovered_at`,
  );
  const groups = new Map<string, number>();
  for (const c of candidates) if (c.incident_group) groups.set(c.incident_group, (groups.get(c.incident_group) ?? 0) + 1);
  out(`\n## Candidates (${candidates.length})`);
  out(`- by source: ${countBy(candidates, (c) => c.source)}`);
  out(`- by discovery: ${countBy(candidates, (c) => c.origin)}`);
  out(`- by status: ${countBy(candidates, (c) => c.status)}`);
  out(`- by fetch result: ${countBy(candidates, (c) => c.fetch_status)}`);
  out(`- by classification: ${countBy(candidates, (c) => c.classification)}`);
  out(`- by relationship: ${countBy(candidates, (c) => c.relationship)}`);
  out(`- with a county: ${candidates.filter((c) => c.county).length}; with an incident date: ${candidates.filter((c) => c.incident_date).length}; with a publication date: ${candidates.filter((c) => c.published_on).length}`);
  out(`- incident groups with more than one article: ${[...groups.values()].filter((n) => n > 1).length} (${[...groups.values()].filter((n) => n > 1).reduce((a, n) => a + n, 0)} articles)`);
  if (!publicLog) {
    console.log("\n== Candidate details (local only)");
    for (const c of candidates) {
      console.log(`- [${c.status}/${c.fetch_status ?? "-"}] ${c.title}\n    ${c.url}\n    ${c.source} · ${c.origin} · published ${c.published_on ?? "?"} · ${c.classification ?? "-"} · county ${c.county ?? "?"} · date ${c.incident_date ?? "?"} · ${c.relationship ?? "-"}${c.incident_group ? " · grouped" : ""}`);
    }
  }

  const { rows: jobRows } = await db.admin.query("select s.name, j.status, j.steps, j.items_seen, j.candidates_created, j.last_error from femicid.backfill_jobs j join femicid.news_sources s on s.id = j.source_id order by s.name");
  out("\n## Backfill");
  for (const j of jobRows) out(`- ${j.name}: ${j.status}, ${j.steps} steps, ${j.items_seen} seen, ${j.candidates_created} kept${j.last_error ? ` — ${redactUrls(j.last_error)}` : ""}`);

  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/live-summary.md", `# Real-source check ${new Date().toISOString()}\n\nSources: ${keys.join(", ")}\n\n${summary.join("\n")}\n`);
  if (!publicLog) {
    writeFileSync(
      "test-results/live-report.json",
      JSON.stringify({ at: new Date().toISOString(), keys, detection: imported.results.map(({ report, ...r }) => ({ ...r, feeds: report?.feeds, sitemaps: report?.sitemaps, problems: report?.problems })), runs, jobs: jobRows, candidates }, null, 2),
    );
  }
  expect(imported.results.length).toBeGreaterThan(0);
});
