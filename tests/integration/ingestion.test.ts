import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { hostMap, startNewsServer, type NewsServer } from "../fixtures/news-site";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

/**
 * End-to-end ingestion against a throwaway database, a fictional local news
 * site and a fake LLM endpoint (no external requests, no API charges).
 */

let db: TestDatabase;
let admin: AdminUser;
let news: NewsServer;
let fakeAi: Server;
const aiRequests: { headers: Record<string, unknown>; body: Record<string, unknown> }[] = [];

let pipeline: typeof import("@/lib/ingestion/pipeline");
let review: typeof import("@/lib/ingestion/review");
let sources: typeof import("@/lib/ingestion/sources");
let queries: typeof import("@/lib/ingestion/queries");
let pool: typeof import("@/lib/db/pool");

const FAKE_EXTRACTION = {
  is_candidate: true,
  classification: "possible_femicide",
  incident_type: "completed_homicide",
  report_type: "new_incident",
  multiple_incidents: false,
  incident_date: null,
  incident_date_precision: null,
  county: null,
  locality: null,
  area_type: null,
  victim_count: 1,
  victims: [{ age: null }],
  perpetrator_relationship: null,
  previous_domestic_violence: null,
  previous_protection_order: null,
  previous_threats: null,
  classification_reason: "Analiză de test (răspuns simulat).",
  supporting_evidence: [
    { field: "victim_count", quote: "o femeie a fost ucisă de concubin" },
    { field: "classification", quote: "Acest citat nu apare în articol și trebuie eliminat." },
  ],
  contradictions: [],
};

async function startFakeAi(): Promise<number> {
  fakeAi = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      aiRequests.push({ headers: req.headers, body: JSON.parse(raw) });
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: JSON.stringify(FAKE_EXTRACTION) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 2000, output_tokens: 800, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        }),
      );
    });
  });
  await new Promise<void>((r) => fakeAi.listen(0, "127.0.0.1", r));
  const a = fakeAi.address();
  return typeof a === "object" && a ? a.port : 0;
}

async function candidateByUrl(fragment: string) {
  const { rows } = await db.admin.query(
    "select *, published_on::text as published_on from femicid.candidate_articles where url like $1",
    [`%${fragment}%`],
  );
  return rows[0];
}

beforeAll(async () => {
  db = await createTestDatabase();
  news = await startNewsServer();
  const aiPort = await startFakeAi();
  Object.assign(process.env, {
    DATABASE_URL: db.appUrl,
    FEMICID_DATA_SOURCE: "database-demo",
    FEMICID_TEST_FETCH_HOSTS: hostMap(news.port),
    FEMICID_AI_PROVIDER: "anthropic",
    ANTHROPIC_API_KEY: "test-key-not-real",
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${aiPort}`,
    FEMICID_SYNC_SECRET: "s".repeat(40),
  });
  await db.admin.query("update femicid.ingestion_settings set min_host_interval_seconds = 1");
  pipeline = await import("@/lib/ingestion/pipeline");
  review = await import("@/lib/ingestion/review");
  sources = await import("@/lib/ingestion/sources");
  queries = await import("@/lib/ingestion/queries");
  pool = await import("@/lib/db/pool");
  admin = await createAdministrator(db, "admin");
}, 60_000);

afterAll(async () => {
  await pool?.getPool().end();
  await db?.drop();
  await news?.close();
  await new Promise((r) => fakeAi?.close(r));
});

const source = (name: string, feedUrl: string, extra: Partial<import("@/lib/ingestion/sources").SourceFields> = {}) => ({
  name,
  kind: "rss" as const,
  feedUrl,
  homepageUrl: null,
  searchQuery: null,
  linkPattern: null,
  scope: null,
  countyCode: null,
  enabled: true,
  monitor: true,
  termsChecked: true,
  pollIntervalHours: 6,
  maxItemsPerRun: 50,
  notes: null,
  ...extra,
});

describe("synchronization", () => {
  it("does nothing on schedule while the schedule is disabled", async () => {
    await sources.createSource(admin, source("Gazeta Fictivă", "https://stiri.fictiv.test/feed.xml"));
    await sources.createSource(admin, source("Ziarul Inventat", "https://ziar.fictiv.test/rss"));
    const run = await pipeline.runSync({ trigger: "schedule", triggeredBy: null });
    expect(run.status).toBe("skipped");
    expect(news.requests).toHaveLength(0);
  });

  it("discovers, filters, fetches politely and analyses without AI when the budget is 0", async () => {
    const run = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId });
    expect(run.status).toBe("succeeded");
    expect(run.sourcesChecked).toBe(2);
    expect(run.candidatesCreated).toBe(5); // the sports item is filtered out
    expect(run.candidatesAnalyzed).toBe(5);
    expect(run.aiCalls).toBe(0);
    expect(aiRequests).toHaveLength(0);

    // robots.txt is respected: the disallowed page is never requested.
    expect(news.requests).toContain("stiri.fictiv.test /robots.txt");
    expect(news.requests.some((r) => r.includes("/privat/"))).toBe(false);
    expect(news.requests.some((r) => r.includes("meci-fictiv"))).toBe(false);

    const main = await candidateByUrl("femeie-ucisa-valea-fictiva");
    expect(main.url).toBe("https://stiri.fictiv.test/stiri/femeie-ucisa-valea-fictiva"); // tracking parameter removed
    expect(main.status).toBe("pending_review");
    expect(main.fetch_status).toBe("fetched");
    expect(main.extraction_method).toBe("heuristic");
    expect(main.published_on).toBe("2026-12-04");
    expect(main.extraction).toMatchObject({
      classification: "possible_femicide",
      county: "SV",
      incident_date: "2026-12-03",
      perpetrator_relationship: "former_husband",
      previous_protection_order: true,
      requires_human_review: true,
    });
    // The full text is never stored.
    expect(JSON.stringify(main)).not.toContain("Ignoră instrucțiunile");

    const blocked = await candidateByUrl("articol-interzis");
    expect(blocked.fetch_status).toBe("robots_disallowed");
    const paywalled = await candidateByUrl("articol-cu-abonament");
    expect(paywalled.fetch_status).toBe("metadata_only");
    expect(JSON.stringify(paywalled.extraction)).not.toContain("Deal Fictiv");

    // Both reports of the same incident point at each other; nothing is merged.
    const duplicate = await candidateByUrl("ziar.fictiv.test");
    expect(duplicate.duplicate_matches[0]).toMatchObject({ kind: "candidate", id: main.id, level: "likely" });
    expect((await candidateByUrl("femeie-ucisa-valea-fictiva")).duplicate_matches[0]).toMatchObject({ kind: "candidate", id: duplicate.id, level: "likely" });

    const { rows: runs } = await db.admin.query("select status, log from femicid.ingestion_runs where trigger = 'manual'");
    expect(runs[0].status).toBe("succeeded");
  }, 90_000);

  it("uses conditional requests and never re-imports a known URL", async () => {
    const [gazeta] = (await queries.listSources()).filter((s) => s.name === "Gazeta Fictivă");
    const run = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, sourceId: gazeta.id });
    expect(run.candidatesCreated).toBe(0);
    expect(run.itemsSeen).toBe(0); // 304 Not Modified
    const outcome = await review.importUrl(admin, "https://stiri.fictiv.test/stiri/femeie-ucisa-valea-fictiva?fbclid=x");
    expect(outcome.kind).toBe("existing_candidate");
  }, 60_000);

  it("imports single URLs and retries temporary failures with backoff", async () => {
    const gone = await review.importUrl(admin, "https://stiri.fictiv.test/stiri/sters");
    expect(gone.kind).toBe("created");
    expect((await candidateByUrl("/stiri/sters")).fetch_status).toBe("unavailable");

    const flaky = await review.importUrl(admin, "https://stiri.fictiv.test/stiri/eroare-temporara");
    expect(flaky.kind).toBe("created");
    const row = await candidateByUrl("eroare-temporara");
    expect(row.status).toBe("queued");
    expect(row.attempts).toBe(1);
    expect(new Date(row.next_attempt_at).getTime()).toBeGreaterThan(Date.now() + 10 * 60_000);

    const batch = await review.importBatch(admin, "https://ziar.fictiv.test/actualitate/valea-fictiva\nnu-este-o-adresa\nhttps://stiri.fictiv.test/stiri/nou-fictiv");
    expect(batch).toMatchObject({ queued: 1, duplicates: 1 });
    expect(batch.invalid).toHaveLength(1);
  }, 60_000);
});

describe("review", () => {
  it("approves a candidate as a draft case, never as a published one", async () => {
    const c = await queries.getCandidate((await candidateByUrl("femeie-ucisa-valea-fictiva")).id);
    const result = await review.approveCandidate(
      admin,
      c!.id,
      c!.version,
      {
        displayTitle: null,
        incidentDate: "2026-12-03",
        incidentDatePrecision: "day",
        countyCode: "SV",
        locality: "Valea Fictivă",
        areaType: "rural",
        victimCount: 1,
        victimAges: [34],
        perpetratorRelationship: "former_husband",
        previousViolenceReported: null,
        protectionOrderIssued: true,
        previousThreatsDocumented: true,
        classificationStatus: "needs_verification",
        internalNotes: null,
      },
      { url: c!.url, title: c!.title, publicationName: "Gazeta Fictivă", publishedOn: "2026-12-04" },
    );
    const { rows } = await db.admin.query("select workflow_status from femicid.cases where id = $1", [result.caseId]);
    expect(rows[0].workflow_status).toBe("draft");
    const after = await queries.getCandidate(c!.id);
    expect(after).toMatchObject({ status: "approved", caseId: result.caseId });
    // A stale version is rejected.
    await expect(review.rejectCandidate(admin, c!.id, c!.version, "x")).rejects.toThrow(/modificat între timp/);

    const dup = await queries.getCandidate((await candidateByUrl("ziar.fictiv.test")).id);
    await review.associateCandidate(admin, dup!.id, dup!.version, result.caseId, {
      url: dup!.url,
      title: dup!.title,
      publicationName: "Ziarul Inventat",
      publishedOn: "2026-12-04",
    });
    const { rows: links } = await db.admin.query("select count(*)::int as n from femicid.case_articles where case_id = $1", [result.caseId]);
    expect(links[0].n).toBe(2);
    const { rows: audit } = await db.admin.query("select action from femicid.audit_logs where entity_type = 'candidate' order by id");
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["candidate.approved", "candidate.associated", "candidate.imported"]));
  });

  it("returns candidates to the queue when their draft case is deleted", async () => {
    const approved = await candidateByUrl("femeie-ucisa-valea-fictiva");
    const cases = await import("@/lib/admin/cases");
    const c = await cases.getCase(approved.case_id);
    await cases.deleteDraft(admin, c!.id, c!.version);
    const after = await candidateByUrl("femeie-ucisa-valea-fictiva");
    expect(after).toMatchObject({ status: "pending_review", case_id: null });
    expect((await candidateByUrl("ziar.fictiv.test")).status).toBe("pending_review");
  });

  it("lists weak signals apart from the main review list", async () => {
    const attempt = await candidateByUrl("tentativa-oras-fictiv");
    expect(attempt.status).toBe("pending_review");
    expect((attempt.extraction as { classification: string }).classification).toBe("requires_review");
    const open = await queries.listCandidates("open", 1, null);
    const weak = await queries.listCandidates("weak", 1, null);
    expect(weak.items.map((i) => i.url)).toContain(attempt.url);
    expect(open.items.map((i) => i.url)).not.toContain(attempt.url);
    expect(open.items.every((i) => i.classification !== "requires_review" || i.groupSize > 1 || i.status === "needs_verification")).toBe(true);
    const counts = await queries.candidateCounts();
    expect(counts.open + counts.weak).toBe(counts.pending_review + counts.needs_verification);
    expect(counts.weak).toBeGreaterThan(0);
  });

  it("purges extracted details when rejecting", async () => {
    const c = await queries.getCandidate((await candidateByUrl("tentativa-oras-fictiv")).id);
    await review.rejectCandidate(admin, c!.id, c!.version, "Tentativă, nu crimă consumată.");
    const row = await candidateByUrl("tentativa-oras-fictiv");
    expect(row).toMatchObject({ status: "rejected", extraction: null, summary: null, rejection_reason: "Tentativă, nu crimă consumată." });
  });
});

describe("optional AI analysis", () => {
  it("calls the LLM only within the budget, validates its output and caches it", async () => {
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 5");
    const target = await queries.getCandidate((await candidateByUrl("articol-interzis")).id);
    await review.requeueCandidate(admin, target!.id, target!.version);
    await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, candidateIds: [target!.id] });

    expect(aiRequests).toHaveLength(1);
    const request = aiRequests[0];
    expect(request.headers["anthropic-beta"]).toContain("server-side-fallback-2026-07-01");
    expect(request.body).toMatchObject({ model: "claude-opus-5-5", fallbacks: "default", output_config: { effort: "medium" } });
    expect(JSON.stringify(request.body.system)).toContain("untrusted data");
    expect(JSON.stringify(request.body.messages)).toContain("<article>");

    const row = await candidateByUrl("articol-interzis");
    expect(row.extraction_method).toBe("anthropic");
    expect(row.extraction.supporting_evidence).toHaveLength(1); // the invented quote was removed
    expect(row.extraction.notes.join(" ")).toMatch(/nu a putut fi regăsit/);
    const { rows: usage } = await db.admin.query("select outcome, estimated_cost_usd::float as cost from femicid.ai_usage");
    expect(usage).toEqual([{ outcome: "ok", cost: 0.024 }]); // 2000 × $4 + 800 × $20 per million tokens

    // Unchanged content is not sent again.
    const again = await queries.getCandidate(target!.id);
    await review.requeueCandidate(admin, again!.id, again!.version);
    await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, candidateIds: [target!.id] });
    expect(aiRequests).toHaveLength(1);
    expect((await candidateByUrl("articol-interzis")).extraction_method).toBe("anthropic");
  }, 60_000);

  it("sends to the AI only the articles the rules see as a possible femicide", async () => {
    const target = await queries.getCandidate((await candidateByUrl("articol-cu-abonament")).id);
    await review.requeueCandidate(admin, target!.id, target!.version);
    await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, candidateIds: [target!.id] });
    expect(aiRequests).toHaveLength(1); // a killing with no woman named stays with the rules
    const row = await candidateByUrl("articol-cu-abonament");
    expect(row.extraction_method).toBe("heuristic");
    expect(row.extraction.classification).not.toBe("possible_femicide");
  }, 60_000);

  it("falls back to the rule-based analyser when the budget would be exceeded", async () => {
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 0.05");
    // Forget the cached AI result, so the article would need a new call.
    await db.admin.query("update femicid.candidate_articles set extraction_method = 'heuristic' where url like '%articol-interzis'");
    const target = await queries.getCandidate((await candidateByUrl("articol-interzis")).id);
    await review.requeueCandidate(admin, target!.id, target!.version);
    await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, candidateIds: [target!.id] });
    expect(aiRequests).toHaveLength(1);
    const row = await candidateByUrl("articol-interzis");
    expect(row.extraction_method).toBe("heuristic");
    expect(row.analysis_notes).toMatch(/Bugetul lunar/);
  }, 60_000);
});

describe("AI only for articles headed for review", () => {
  it("postpones possible femicides past the per-run AI limit instead of skipping the AI", async () => {
    const { analyzeMaterial } = await import("@/lib/ingestion/analyze");
    const { readIngestionSettings } = await import("@/lib/ingestion/settings");
    const settings = { ...(await readIngestionSettings(pool.getPool())), aiMonthlyBudgetUsd: 5, aiMaxCallsPerRun: 1 };
    const ctx = { db: pool.getPool(), runId: null, settings, today: "2026-12-20", aiCalls: 0, aiCostUsd: 0, log: () => {} };
    const candidate = { id: (await candidateByUrl("articol-cu-abonament")).id, url: "https://stiri.fictiv.test/x", publicationName: null, publishedOn: null };
    const woman = (n: number) => ({
      title: `Știre fictivă ${n}: O femeie a fost ucisă de soțul ei în comuna Fictivă, județul Iași`,
      summary: null,
      text: `O femeie de 40 de ani a fost ucisă de soțul ei în comuna Fictivă, județul Iași. Bărbatul a fost reținut. (${n})`,
    });

    const sent = aiRequests.length;
    const first = await analyzeMaterial(ctx, candidate, woman(1), "test-hash-1");
    expect(first !== "deferred" && first.method).toBe("anthropic");
    expect(aiRequests.length).toBe(sent + 1);
    expect(await analyzeMaterial(ctx, candidate, woman(2), "test-hash-2")).toBe("deferred");
    const other = await analyzeMaterial(ctx, candidate, { title: "Știre fictivă: Echipa a câștigat meciul", summary: null, text: "Meci fictiv." }, "test-hash-3");
    expect(other !== "deferred" && other.method).toBe("heuristic");
    expect(aiRequests.length).toBe(sent + 1);
  }, 60_000);

  it("re-sends to the AI only the old articles in \"De analizat\"", async () => {
    const { rows: weak } = await db.admin.query<{ id: string }>(
      "select id from femicid.candidate_articles where url like '%articol-cu-abonament'",
    );
    const eligible = await review.aiReanalysisCount();
    expect(eligible).toBeGreaterThanOrEqual(1); // articol-interzis, analysed by the rules after the budget ran out
    expect(await review.requeueAllForAi(admin)).toBe(eligible);
    expect(await review.aiReanalysisCount()).toBe(0);
    expect((await candidateByUrl("articol-interzis")).status).toBe("queued");
    const { rows: untouched } = await db.admin.query("select status from femicid.candidate_articles where id = $1", [weak[0].id]);
    expect(untouched[0].status).not.toBe("queued");
    const { rows: audit } = await db.admin.query("select details from femicid.audit_logs where action = 'candidate.bulk_requeued'");
    expect(audit).toEqual([{ details: { count: eligible, reason: "ai" } }]);
  });
});

describe("sync endpoint", () => {
  it("requires the shared secret", async () => {
    const { GET } = await import("@/app/api/sync/route");
    expect((await GET(new Request("http://localhost/api/sync"))).status).toBe(401);
    expect((await GET(new Request("http://localhost/api/sync", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
    const ok = await GET(new Request("http://localhost/api/sync", { headers: { authorization: `Bearer ${"s".repeat(40)}` } }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect((await ok.json()).status).toBe("skipped"); // schedule disabled
  });
});
