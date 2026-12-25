import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { hostMap, startNewsServer, type NewsServer } from "../fixtures/news-site";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

/**
 * Automated collection against a throwaway database and a fictional local
 * site: source detection, sitemap / listing / GDELT discovery, historical
 * backfill, automatic incident grouping and one-click approval.
 * No external requests and no AI (the rule-based analyser is used).
 */

let db: TestDatabase;
let admin: AdminUser;
let second: AdminUser;
let news: NewsServer;

let pipeline: typeof import("@/lib/ingestion/pipeline");
let sources: typeof import("@/lib/ingestion/sources");
let setup: typeof import("@/lib/ingestion/source-setup");
let backfill: typeof import("@/lib/ingestion/backfill");
let incidents: typeof import("@/lib/ingestion/incident-review");
let cases: typeof import("@/lib/admin/cases");
let pool: typeof import("@/lib/db/pool");

async function candidate(fragment: string) {
  const { rows } = await db.admin.query("select *, published_on::text as published_on from femicid.candidate_articles where url like $1", [`%${fragment}%`]);
  return rows[0];
}

const isoDay = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  db = await createTestDatabase();
  news = await startNewsServer();
  Object.assign(process.env, {
    DATABASE_URL: db.appUrl,
    FEMICID_DATA_SOURCE: "database-demo",
    FEMICID_TEST_FETCH_HOSTS: hostMap(news.port),
    FEMICID_AI_PROVIDER: "heuristic",
  });
  delete process.env.ANTHROPIC_API_KEY;
  await db.admin.query("update femicid.ingestion_settings set min_host_interval_seconds = 1, max_backfill_steps_per_run = 20, max_fetches_per_run = 100");
  pipeline = await import("@/lib/ingestion/pipeline");
  sources = await import("@/lib/ingestion/sources");
  setup = await import("@/lib/ingestion/source-setup");
  backfill = await import("@/lib/ingestion/backfill");
  incidents = await import("@/lib/ingestion/incident-review");
  cases = await import("@/lib/admin/cases");
  pool = await import("@/lib/db/pool");
  admin = await createAdministrator(db, "admin");
  second = await createAdministrator(db, "editor");
}, 60_000);

afterAll(async () => {
  await pool?.getPool().end();
  await db?.drop();
  await news?.close();
});

describe("source setup", () => {
  it("detects a site's feed and sitemap and creates disabled sources", async () => {
    const result = await setup.setupFromSite(admin, "https://arhiva.fictiv.test/", { name: null, scope: "regional", countyCode: "VS" });
    expect(result.error).toBeNull();
    expect(result.created).toBe(2);
    expect(result.report).toMatchObject({ robots: "ok", homepageAllowed: true });
    // A feed announced on the page but published on another host is never fetched or used.
    expect(result.report?.problems).toContain("Fluxuri ignorate, publicate pe alt site decât al publicației: stiri.fictiv.test.");
    expect(news.requests).not.toContain("stiri.fictiv.test /feed.xml");
    const { rows } = await db.admin.query("select name, kind, feed_url, enabled, monitor, scope, county_code from femicid.news_sources order by kind");
    expect(rows).toEqual([
      expect.objectContaining({ kind: "rss", feed_url: "https://arhiva.fictiv.test/feed/", enabled: false, monitor: true, scope: "regional", county_code: "VS" }),
      expect.objectContaining({ kind: "sitemap", feed_url: "https://arhiva.fictiv.test/sitemap_index.xml", enabled: false, monitor: false }),
    ]);
    // Detecting again creates nothing new.
    expect((await setup.setupFromSite(admin, "https://arhiva.fictiv.test/", { name: null, scope: "regional", countyCode: "VS" })).created).toBe(0);
  }, 60_000);

  it("refuses to enable a source before the terms are confirmed, then enables national, then all", async () => {
    const { rows } = await db.admin.query("select id from femicid.news_sources where kind = 'rss'");
    await expect(
      sources.updateSource(admin, rows[0].id, {
        name: "Arhiva Fictivă",
        kind: "rss",
        feedUrl: "https://arhiva.fictiv.test/feed/",
        homepageUrl: null,
        searchQuery: null,
        linkPattern: null,
        scope: "regional",
        countyCode: "VS",
        enabled: true,
        monitor: true,
        termsChecked: false,
        pollIntervalHours: 3,
        maxItemsPerRun: 100,
        notes: null,
      }),
    ).rejects.toThrow(/condițiile de utilizare/);
    // "national" enables only national publications (both are regional here).
    expect(await sources.enableSources(admin, "national")).toBe(0);
    await db.admin.query("update femicid.news_sources set scope = 'national', county_code = null where kind = 'sitemap'");
    expect(await sources.enableSources(admin, "national")).toBe(1);
    const { rows: states } = await db.admin.query("select kind, enabled from femicid.news_sources order by kind");
    expect(states).toEqual([{ kind: "rss", enabled: false }, { kind: "sitemap", enabled: true }]);
    expect(await sources.enableSources(admin, "all")).toBe(1);
    await db.admin.query("update femicid.news_sources set scope = 'regional', county_code = 'VS' where kind = 'sitemap'");
    const { rows: audit } = await db.admin.query("select count(*)::int as n from femicid.audit_logs where action = 'source.enabled'");
    expect(audit[0].n).toBe(2);
  });
});

describe("historical backfill", () => {
  it("only accepts sensible periods", () => {
    expect(() => backfill.validateBackfill({ sourceIds: "all", fromDate: "1999-12-31", toDate: "2019-01-01", maxSteps: 10 }, isoDay(0))).toThrow();
    expect(() => backfill.validateBackfill({ sourceIds: "all", fromDate: "2019-02-01", toDate: "2019-01-01", maxSteps: 10 }, isoDay(0))).toThrow();
    expect(() => backfill.validateBackfill({ sourceIds: "all", fromDate: "2019-01-01", toDate: isoDay(2), maxSteps: 10 }, isoDay(0))).toThrow();
  });

  it("walks the sitemap archive for the period, then analyses and groups the reports", async () => {
    const created = await backfill.createBackfillJobs(admin, { sourceIds: "all", fromDate: "2019-01-01", toDate: "2019-12-31", maxSteps: 50 }, isoDay(0));
    expect(created).toEqual({ created: 1, skipped: 0, done: 0 }); // only the sitemap source supports backfill
    expect(await backfill.backfillEligibleCount()).toBe(0);

    const run = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId });
    expect(run.status).toBe("succeeded");

    // The 2025 sitemap is outside the period and is never requested; the sports item is filtered by topic.
    expect(news.requests).not.toContain("arhiva.fictiv.test /sitemap-2025-01.xml");
    expect(await candidate("echipa-fictiva")).toBeUndefined();

    const [job] = await backfill.listBackfillJobs();
    expect(job).toMatchObject({ status: "completed", steps: 3, candidatesCreated: 3, queued: 0 });

    // The archive from that start date has been searched in full: a new search does not repeat it,
    // while a search reaching further back does.
    expect(await backfill.createBackfillJobs(admin, { sourceIds: "all", fromDate: "2019-01-01", toDate: "2019-12-31", maxSteps: 50 }, isoDay(0))).toEqual({
      created: 0,
      skipped: 0,
      done: 1,
    });

    // A search that stopped at its step limit did not reach the end of the archive:
    // the source is offered again and the new search continues where it stopped.
    const pending = { started: true, pending: ["https://arhiva.fictiv.test/sitemap-2019-09.xml"] };
    await db.admin.query("update femicid.backfill_jobs set max_steps = steps, cursor = $1 where from_date = '2019-01-01'", [JSON.stringify(pending)]);
    expect(await backfill.backfillEligibleCount()).toBe(1);
    expect(await backfill.createBackfillJobs(admin, { sourceIds: "all", fromDate: "2019-01-01", toDate: "2019-12-31", maxSteps: 50 }, isoDay(0))).toEqual({
      created: 1,
      skipped: 0,
      done: 0,
    });
    const { rows: resumed } = await db.admin.query("select cursor from femicid.backfill_jobs where status = 'queued' and from_date = '2019-01-01'");
    expect(resumed[0].cursor).toEqual(pending);
    await db.admin.query("update femicid.backfill_jobs set status = 'cancelled' where status = 'queued' and from_date = '2019-01-01'");

    // A repeated search (e.g. after a filter change) reads the archive again from the start.
    expect(await backfill.backfillSourceCount()).toBe(1);
    const again = await backfill.createBackfillJobs(
      admin,
      { sourceIds: "all", fromDate: "2019-01-01", toDate: "2019-12-31", maxSteps: 50, repeat: true },
      isoDay(0),
    );
    expect(again).toEqual({ created: 1, skipped: 0, done: 0 });
    const { rows: fresh } = await db.admin.query("select cursor from femicid.backfill_jobs where status = 'queued' and from_date = '2019-01-01'");
    expect(fresh[0].cursor).toEqual({});
    await db.admin.query("update femicid.backfill_jobs set status = 'cancelled' where status = 'queued' and from_date = '2019-01-01'");

    const earlier = await backfill.createBackfillJobs(admin, { sourceIds: "all", fromDate: "2018-01-01", toDate: "2018-12-31", maxSteps: 50 }, isoDay(0));
    expect(earlier).toEqual({ created: 1, skipped: 0, done: 0 });
    await db.admin.query("update femicid.backfill_jobs set status = 'cancelled' where from_date = '2018-01-01'");

    const first = await candidate("femeie-ucisa-de-concubin-in-satul-luna-fictiva-1001");
    const second = await candidate("concubinul-arestat-1002");
    expect(first).toMatchObject({ origin: "backfill", priority: 1, status: "pending_review", published_on: "2019-05-12" });
    expect(first.extraction).toMatchObject({ county: "VS", incident_date: "2019-05-11" });
    // The slug-derived title was replaced by the page headline.
    expect(second.title).toBe("Știre fictivă: Crima din satul Luna Fictivă – concubinul femeii ucise, arestat preventiv");
    expect(second.provisional_title).toBe(false);
    // Both reports of the same incident were grouped automatically.
    expect(first.incident_group).not.toBeNull();
    expect(second.incident_group).toBe(first.incident_group);
    // A different incident is not grouped with them.
    expect((await candidate("fiul-ei-in-orasul-fictiv")).incident_group).toBeNull();
  }, 120_000);
});

describe("one-click review", () => {
  it("shows the group as one incident with merged facts", async () => {
    const view = await incidents.getIncident((await candidate("concubinul-arestat-1002")).id);
    expect(view!.members).toHaveLength(2);
    expect(view!.merged.fields).toMatchObject({ countyCode: "VS", incidentDate: "2019-05-11", incidentDatePrecision: "day", victimCount: 1 });
    expect(view!.merged.primaryId).toBe((await candidate("-1001")).id);
    expect(view!.merged.attachable).toHaveLength(2);
  });

  it("rejects a stale decision", async () => {
    const id = (await candidate("-1001")).id;
    const view = await incidents.getIncident(id);
    await db.admin.query("update femicid.candidate_articles set review_note = 'x' where id = $1", [id]);
    await expect(incidents.approveIncident(admin, id, view!.token, "publish")).rejects.toThrow(/modificate între timp/);
  });

  it("waits for a second editor when independent approval is required", async () => {
    process.env.FEMICID_REQUIRE_INDEPENDENT_APPROVAL = "true";
    try {
      const id = (await candidate("-1001")).id;
      const view = await incidents.getIncident(id);
      const result = await incidents.approveIncident(admin, id, view!.token, "publish");
      expect(result).toMatchObject({ published: false, awaitingSecondEditor: true, attached: 2, leftInQueue: 0 });
      const { rows } = await db.admin.query("select workflow_status, classification_status from femicid.cases where id = $1", [result.caseId]);
      expect(rows[0]).toEqual({ workflow_status: "in_review", classification_status: "meets_criteria" });
      // The same editor cannot publish it; another can.
      const c = await cases.getCase(result.caseId);
      await expect(cases.transitionCase(admin, result.caseId, c!.version, "publish", null)).rejects.toThrow();
      await cases.transitionCase(second, result.caseId, c!.version, "publish", null);
      const { rows: pub } = await db.admin.query("select count(*)::int as n from femicid.public_cases where id = $1", [result.caseId]);
      expect(pub[0].n).toBe(1);
      expect((await candidate("-1002")).status).toBe("approved");
    } finally {
      delete process.env.FEMICID_REQUIRE_INDEPENDENT_APPROVAL;
    }
  });

  it("approves and publishes in one step, with the original headline and both sources", async () => {
    // A single article (no group): the Galați report.
    const id = (await candidate("fiul-ei-in-orasul-fictiv")).id;
    const view = await incidents.getIncident(id);
    const result = await incidents.approveIncident(admin, id, view!.token, "publish");
    expect(result).toMatchObject({ published: true, attached: 1 });
    const { rows } = await db.admin.query(
      `select c.workflow_status, c.county_code, c.incident_date::text as incident_date, a.title
         from femicid.cases c join femicid.articles a on a.id = c.primary_article_id where c.id = $1`,
      [result.caseId],
    );
    expect(rows[0]).toEqual({ workflow_status: "published", county_code: "GL", incident_date: "2019-06-02", title: "Știre fictivă: Femeie ucisă de fiul ei în Oraș Fictiv" });
    const { rows: audit } = await db.admin.query("select action from femicid.audit_logs where case_id = $1 order by id", [result.caseId]);
    expect(audit.map((a) => a.action)).toEqual(["case.created", "case.submitted_for_review", "case.published", "incident.published"]);
  });
});

describe("listing pages and GDELT", () => {
  it("pages through a listing until pages repeat, and searches GDELT's recent window", async () => {
    const listingId = await sources.createSource(admin, {
      name: "Arhiva Fictivă – Eveniment",
      kind: "listing",
      feedUrl: "https://arhiva.fictiv.test/eveniment/page/{page}",
      homepageUrl: null,
      searchQuery: null,
      linkPattern: null,
      scope: "regional",
      countyCode: "VS",
      enabled: true,
      monitor: false,
      termsChecked: true,
      pollIntervalHours: 6,
      maxItemsPerRun: 100,
      notes: null,
    });
    const gdeltId = await sources.createSource(admin, {
      name: "GDELT fictiv",
      kind: "gdelt",
      feedUrl: "https://gdelt.fictiv.test/api/v2/doc/doc?query=test&mode=ArtList&format=json",
      homepageUrl: null,
      searchQuery: "test",
      linkPattern: null,
      scope: "search",
      countyCode: null,
      enabled: true,
      monitor: false,
      termsChecked: true,
      pollIntervalHours: 2,
      maxItemsPerRun: 250,
      notes: null,
    });
    const created = await backfill.createBackfillJobs(admin, { sourceIds: [listingId, gdeltId], fromDate: isoDay(-2), toDate: isoDay(0), maxSteps: 50 }, isoDay(0));
    expect(created.created).toBe(2);
    await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId });

    const jobs = await backfill.listBackfillJobs();
    const listing = jobs.find((j) => j.sourceKind === "listing")!;
    const gdelt = jobs.find((j) => j.sourceKind === "gdelt")!;
    expect(listing).toMatchObject({ status: "completed", steps: 3 }); // page 3 repeats page 2
    expect(gdelt.status).toBe("completed");
    expect(gdelt.steps).toBeGreaterThanOrEqual(2);
    expect(news.requests.filter((r) => r.startsWith("gdelt.fictiv.test /api")).length).toBe(gdelt.steps);

    // Listing pages carry no dates, so their articles are kept and analysed.
    expect(await candidate("fostul-iubit-in-comuna-fictiva-1301")).toMatchObject({ origin: "backfill", status: "pending_review" });
    // The road accident is filtered out; the already known 2019 article is not imported twice.
    expect(await candidate("accident-pe-drumul-fictiv")).toBeUndefined();
    const { rows } = await db.admin.query("select count(*)::int as n from femicid.candidate_articles where url like '%-1001.html'");
    expect(rows[0].n).toBe(1);
    // GDELT: only the article seen inside the period, never the one outside it.
    expect(await candidate("gasita-de-gdelt-2001")).toMatchObject({ origin: "backfill", published_on: "2026-12-18" });
    expect(await candidate("meci-fictiv-2002")).toBeUndefined();
  }, 120_000);

  it("rejects a whole incident and detaches an article from a wrong group", async () => {
    const a = await candidate("fostul-iubit-in-comuna-fictiva-1301");
    const b = await candidate("gasita-de-gdelt-2001");
    // Group them by hand to simulate a wrong automatic grouping.
    await db.admin.query("update femicid.candidate_articles set incident_group = $1 where id = any($2::uuid[])", [a.id, [a.id, b.id]]);
    let view = await incidents.getIncident(a.id);
    expect(view!.members).toHaveLength(2);
    await incidents.detachCandidate(admin, b.id, view!.token);
    expect(await candidate("gasita-de-gdelt-2001")).toMatchObject({ incident_group: null, grouping_locked: true });
    expect((await candidate("fostul-iubit-in-comuna-fictiva-1301")).incident_group).toBeNull();

    view = await incidents.getIncident(a.id);
    expect(view!.members).toHaveLength(1);
    expect(await incidents.rejectIncident(admin, a.id, view!.token, "Informații insuficiente sau neverificabile.")).toBe(1);
    expect(await candidate("fostul-iubit-in-comuna-fictiva-1301")).toMatchObject({ status: "rejected", extraction: null });
    await expect(incidents.rejectIncident(admin, a.id, view!.token, "x")).rejects.toThrow(/decizie/);
  });
});

describe("sources served from another site", () => {
  it("never fetches a feed that is not on the publication's own site", async () => {
    const id = await sources.createSource(admin, {
      name: "Arhiva Fictivă (flux preluat)",
      kind: "rss",
      feedUrl: "https://stiri.fictiv.test/feed.xml",
      homepageUrl: "https://arhiva.fictiv.test/",
      searchQuery: null,
      linkPattern: null,
      scope: "national",
      countyCode: null,
      enabled: true,
      monitor: true,
      termsChecked: true,
      pollIntervalHours: 1,
      maxItemsPerRun: 100,
      notes: null,
    });
    const before = news.requests.filter((r) => r === "stiri.fictiv.test /feed.xml").length;
    const run = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, sourceId: id });
    expect(run.failures).toBe(1);
    expect(run.candidatesCreated).toBe(0);
    expect(news.requests.filter((r) => r === "stiri.fictiv.test /feed.xml").length).toBe(before);
    await db.admin.query("update femicid.news_sources set enabled = false where id = $1", [id]);
  });
});

describe("coverage start", () => {
  it("never searches archives before the coverage start date", async () => {
    // The archive site's sitemap source from the first test.
    const { rows: src } = await db.admin.query("select id from femicid.news_sources where feed_url = 'https://arhiva.fictiv.test/sitemap_index.xml'");
    const id: string = src[0].id;
    await db.admin.query("update femicid.news_sources set enabled = true where id = $1", [id]);
    await db.admin.query("update femicid.backfill_jobs set status = 'cancelled' where source_id = $1 and status in ('queued', 'running')", [id]);
    // A job created before the coverage start date was set.
    await backfill.createBackfillJobs(admin, { sourceIds: [id], fromDate: "2015-01-01", toDate: isoDay(0), maxSteps: 50 }, isoDay(0));
    const { rows: job } = await db.admin.query("select id from femicid.backfill_jobs where source_id = $1 and status = 'queued'", [id]);
    expect(job).toHaveLength(1);
    const jobId: string = job[0].id;
    await db.admin.query("update femicid.dataset_settings set coverage_start = '2025-01-01'");
    try {
      await expect(
        backfill.createBackfillJobs(admin, { sourceIds: [id], fromDate: "2024-12-31", toDate: isoDay(0), maxSteps: 50 }, isoDay(0)),
      ).rejects.toThrow(/înainte de începutul perioadei acoperite \(1 ianuarie 2025\)/);

      await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId });
      const { rows } = await db.admin.query("select from_date::text as from_date, status from femicid.backfill_jobs where id = $1", [jobId]);
      expect(rows[0].from_date).toBe("2025-01-01");
      expect(rows[0].status).not.toBe("cancelled");

      // A job that ends before the coverage start is stopped.
      await db.admin.query("update femicid.backfill_jobs set from_date = '2015-01-01', to_date = '2016-01-01', status = 'queued', finished_at = null where id = $1", [jobId]);
      await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId });
      const { rows: after } = await db.admin.query("select status from femicid.backfill_jobs where id = $1", [jobId]);
      expect(after[0].status).toBe("cancelled");
    } finally {
      await db.admin.query("update femicid.dataset_settings set coverage_start = null");
      await db.admin.query("update femicid.backfill_jobs set status = 'cancelled' where id = $1 and status in ('queued', 'running')", [jobId]);
      await db.admin.query("update femicid.news_sources set enabled = false where id = $1", [id]);
    }
  });
});

describe("queue pruning", () => {
  it("drops unfetched discovered articles the strict filter would not queue (for example from broad mode), keeps the rest", async () => {
    const { rows: src } = await db.admin.query("select id from femicid.news_sources order by created_at limit 1");
    const insert = (url: string, title: string, provisional: boolean, attempts = 0) =>
      db.admin.query(
        `insert into femicid.candidate_articles (source_id, origin, url, title, provisional_title, publication_name, attempts)
         values ($1, 'backfill', $2, $3, $4, 'Arhivă fictivă', $5)`,
        [src[0].id, url, title, provisional, attempts],
      );
    await insert("https://arhiva.fictiv.test/barbat-ucis-in-bataie-prune", "Barbat ucis in bataie intr-un sat fictiv", true);
    await insert("https://arhiva.fictiv.test/femeie-ucisa-de-concubin-prune", "Femeie ucisa de concubin intr-un sat fictiv", true);
    await insert("https://arhiva.fictiv.test/titlu-real-prune", "Bărbat ucis într-un sat fictiv", false);
    await insert("https://arhiva.fictiv.test/incercat-deja-prune", "Barbat ucis intr-un oras fictiv", true, 1);
    await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, discover: false });
    const { rows } = await db.admin.query("select url from femicid.candidate_articles where url like '%-prune'");
    const urls = rows.map((r) => r.url as string);
    expect(urls.some((u) => u.includes("barbat-ucis-in-bataie"))).toBe(false);
    expect(urls.some((u) => u.includes("femeie-ucisa-de-concubin"))).toBe(true);
    expect(urls.some((u) => u.includes("titlu-real"))).toBe(false); // a real title, queued while the filter was broad
    expect(urls.some((u) => u.includes("incercat-deja"))).toBe(true);
  });
});
