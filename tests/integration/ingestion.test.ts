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
  femicide_basis: "partner",
  classification_reason: "Analiză de test (răspuns simulat).",
  supporting_evidence: [
    { field: "victim_count", quote: "o femeie a fost ucisă de concubin" },
    { field: "classification", quote: "Acest citat nu apare în articol și trebuie eliminat." },
  ],
  contradictions: [],
};

/** The fake model's answer for an article about a "sat inventat": not a femicide. */
const NOT_RELEVANT = {
  ...FAKE_EXTRACTION,
  is_candidate: false,
  classification: "not_relevant",
  femicide_basis: "none",
  victim_count: null,
  victims: [],
  classification_reason: "Articolul de test nu descrie uciderea unei femei.",
  supporting_evidence: [],
};

/** A clear verdict with a county: the AI publishes it on its own. */
const CLEAR_FEMICIDE = {
  ...FAKE_EXTRACTION,
  county: "Iași",
  locality: "Comuna Fictivă",
  incident_date: "2026-12-05",
  incident_date_precision: "day",
  victims: [{ age: 41 }],
  perpetrator_relationship: "husband",
  supporting_evidence: [],
};

/** Another incident, reported by two fictional publications. */
const PARALLEL_FEMICIDE = {
  ...CLEAR_FEMICIDE,
  county: "Cluj",
  locality: "Satul Fictiv Nou",
  incident_date: "2026-12-10",
  victims: [{ age: 30 }],
  perpetrator_relationship: "partner",
};

/** Same county as CLEAR_FEMICIDE, nothing else known: resembles its case only weakly. */
const VAGUE_FEMICIDE = { ...CLEAR_FEMICIDE, incident_date: null, incident_date_precision: null, locality: null, victims: [{ age: null }], perpetrator_relationship: null };

/** The killing of CLEAR_FEMICIDE told with other details: too different for the rules to see a resemblance. */
const RETOLD_FEMICIDE = { ...CLEAR_FEMICIDE, incident_date: "2026-12-08", locality: "Alt Sat Fictiv", victims: [{ age: 60 }], perpetrator_relationship: "partner" };

/** Another killing in a town where a similar one was reported months before; the article gives no date. */
const LATER_FEMICIDE = {
  ...CLEAR_FEMICIDE,
  county: "Vaslui",
  locality: "Orașul Fictiv de Sus",
  incident_date: null,
  incident_date_precision: null,
  victims: [{ age: null }],
  perpetrator_relationship: "family_member",
  femicide_basis: "family",
};

/** A sentence reported a year later: the fake model leaves the date out, although the article gives it ("22 iunie anul trecut"). */
const SENTENCE_FEMICIDE = {
  ...CLEAR_FEMICIDE,
  report_type: "follow_up",
  county: "Tulcea",
  locality: "Satul Fictiv Vechi",
  incident_date: null,
  incident_date_precision: null,
};

/** She died two months after the attack, which is the incident date. */
const LATE_DEATH_FEMICIDE = {
  ...CLEAR_FEMICIDE,
  county: "Gorj",
  locality: "Satul Fictiv de Jos",
  incident_date: "2025-12-27",
  victims: [{ age: 71 }],
  perpetrator_relationship: "family_member",
  femicide_basis: "family",
};

function fakeAnswer(raw: string) {
  const body = JSON.parse(raw);
  if (JSON.stringify(body.system).includes("check a published record")) return { verdict: "femicide", basis: "partner", women_ages: [], reason: "Răspuns simulat." };
  if (JSON.stringify(body.system).includes("one record per incident")) {
    // Same-incident question: the "campionatul" and "alte detalii" reports are about the first record listed.
    const prompt: string = body.messages[0].content;
    const first = /<records>\nid: ([^;]+);/.exec(prompt)?.[1] ?? null;
    return { same_incident_id: /campionatul|alte detalii/.test(prompt) ? first : null, reason: "Răspuns simulat." };
  }
  if (raw.includes("câștigat campionatul")) return VAGUE_FEMICIDE;
  if (raw.includes("alte detalii")) return RETOLD_FEMICIDE;
  if (raw.includes("dosarul paralel")) return PARALLEL_FEMICIDE;
  if (raw.includes("cearta inventată")) return LATER_FEMICIDE;
  if (raw.includes("sentința inventată")) return SENTENCE_FEMICIDE;
  if (raw.includes("urmările inventate")) return LATE_DEATH_FEMICIDE;
  if (raw.includes("sat inventat")) return NOT_RELEVANT;
  // Two fictional pages the fake model "reads" as reports of the same clear femicide.
  if (raw.includes("câștigat meciul") || raw.includes("Luna Fictivă")) return CLEAR_FEMICIDE;
  return FAKE_EXTRACTION;
}

const parallelWaiting: (() => void)[] = [];

async function startFakeAi(): Promise<number> {
  fakeAi = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      aiRequests.push({ headers: req.headers, body: JSON.parse(raw) });
      const respond = () => res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: JSON.stringify(fakeAnswer(raw)) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 2000, output_tokens: 800, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        }),
      );
      // The two "dosarul paralel" analyses are answered together, so their
      // decisions would overlap if the pipeline did not serialize them.
      if (raw.includes("dosarul paralel") && !JSON.stringify(JSON.parse(raw).system).includes("one record per incident")) {
        parallelWaiting.push(respond);
        if (parallelWaiting.length === 2) parallelWaiting.splice(0).forEach((r) => r());
        else setTimeout(() => parallelWaiting.splice(0).forEach((r) => r()), 5_000);
      } else respond();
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

    // The AI's verdict is final: a femicide is published (here with an unknown county).
    expect(row).toMatchObject({ status: "approved", reviewed_by: null });

    // Unchanged content is not sent again.
    const { analyzeMaterial } = await import("@/lib/ingestion/analyze");
    const { readIngestionSettings } = await import("@/lib/ingestion/settings");
    const ctx = { db: pool.getPool(), runId: null, settings: await readIngestionSettings(pool.getPool()), today: "2026-12-20", aiCalls: 0, aiCostUsd: 0, log: () => {} };
    const material = { title: "Alt titlu", summary: null, text: "Același conținut, după hash." };
    const reused = await analyzeMaterial(ctx, { id: row.id, url: row.url, publicationName: null, publishedOn: null }, material, row.content_hash);
    expect(reused !== "deferred" && reused.method).toBe("anthropic");
    expect(aiRequests).toHaveLength(1);
  }, 60_000);

  it("falls back to the rule-based analyser when the budget would be exceeded", async () => {
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 0.05");
    const target = await queries.getCandidate((await candidateByUrl("articol-cu-abonament")).id);
    await review.requeueCandidate(admin, target!.id, target!.version);
    await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, candidateIds: [target!.id] });
    expect(aiRequests).toHaveLength(1);
    const row = await candidateByUrl("articol-cu-abonament");
    expect(row.extraction_method).toBe("heuristic");
    expect(row.analysis_notes).toMatch(/Bugetul lunar/);
  }, 60_000);
});

describe("AI for every article", () => {
  it("sends weak signals to the AI too, and postpones articles past the per-run limit", async () => {
    const { analyzeMaterial } = await import("@/lib/ingestion/analyze");
    const { readIngestionSettings } = await import("@/lib/ingestion/settings");
    const settings = { ...(await readIngestionSettings(pool.getPool())), aiMonthlyBudgetUsd: 5, aiMaxCallsPerRun: 1 };
    const ctx = { db: pool.getPool(), runId: null, settings, today: "2026-12-20", aiCalls: 0, aiCostUsd: 0, log: () => {} };
    const candidate = { id: (await candidateByUrl("articol-cu-abonament")).id, url: "https://stiri.fictiv.test/x", publicationName: null, publishedOn: null };

    const sent = aiRequests.length;
    const weak = await analyzeMaterial(ctx, candidate, { title: "Știre fictivă: Crimă într-un sat inventat", summary: null, text: "Anchetă fictivă." }, "test-hash-1");
    expect(weak !== "deferred" && weak.method).toBe("anthropic");
    expect(aiRequests.length).toBe(sent + 1);
    const next = { title: "Știre fictivă: O femeie a fost ucisă în comuna Fictivă", summary: null, text: "Text fictiv." };
    expect(await analyzeMaterial(ctx, candidate, next, "test-hash-2")).toBe("deferred");
    expect(aiRequests.length).toBe(sent + 1);
  }, 60_000);

  it("re-sends to the AI the old articles that only the rules sorted", async () => {
    const eligible = await review.aiReanalysisCount();
    expect(eligible).toBeGreaterThanOrEqual(1); // articol-cu-abonament, analysed by the rules after the budget ran out
    expect(await review.requeueAllForAi(admin)).toBe(eligible);
    expect(await review.aiReanalysisCount()).toBe(0);
    expect((await candidateByUrl("articol-cu-abonament")).status).toBe("queued");
    expect((await candidateByUrl("articol-interzis")).status).not.toBe("queued"); // already analysed by the AI
    const { rows: audit } = await db.admin.query("select details from femicid.audit_logs where action = 'candidate.bulk_requeued'");
    expect(audit).toEqual([{ details: { count: eligible, reason: "ai" } }]);
  });

  it("pauses a scheduled analysis when the monthly budget is spent, instead of sorting by rules", async () => {
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 0.05, ai_max_calls_per_run = 20");
    const sent = aiRequests.length;
    const summary = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, discover: false });
    expect(aiRequests.length).toBe(sent);
    expect((await candidateByUrl("articol-cu-abonament")).status).toBe("queued");
    const { rows } = await db.admin.query("select log from femicid.ingestion_runs where id = $1", [summary.runId]);
    expect(JSON.stringify(rows[0].log)).toContain("Analiza AI este în pauză");
  }, 60_000);

  it("rejects automatically what the AI finds not to be about a femicide", async () => {
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 5, ai_max_calls_per_run = 20");
    const target = await candidateByUrl("articol-cu-abonament"); // queued again by the bulk re-send
    expect(target.status).toBe("queued");
    await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, candidateIds: [target.id] });
    const row = await candidateByUrl("articol-cu-abonament");
    expect(row).toMatchObject({ status: "rejected", reviewed_by: null, extraction_method: "anthropic" });
    expect(row.rejection_reason).toBe("Respins automat de analiza AI: Articolul de test nu descrie uciderea unei femei.");
    expect(row.extraction.classification).toBe("not_relevant");
    expect((await queries.getCandidate(row.id))!.decidedByAi).toBe(true);
    // Nothing the AI rejected is listed for review.
    expect(await review.aiReanalysisCount()).toBe(0);
  }, 60_000);

  it("analyses again an address the AI rejected under older rules, once somebody imports it", async () => {
    const { id, url } = await candidateByUrl("articol-cu-abonament");
    const set = (fields: string) => db.admin.query(`update femicid.candidate_articles set ${fields} where id = $1`, [id]);
    // Rejected under the current rules, or by an editor: the decision stands.
    expect(await review.importBatch(admin, url)).toMatchObject({ queued: 0, duplicates: 1 });
    await set(`methodology_version = '2026-12-v13', reviewed_by = '${admin.userId}'`);
    expect(await review.importBatch(admin, url)).toMatchObject({ queued: 0, duplicates: 1 });
    expect((await review.importUrl(admin, url)).kind).toBe("existing_candidate");

    await set("reviewed_by = null");
    expect(await review.importBatch(admin, url)).toMatchObject({ queued: 1, duplicates: 0 });
    expect(await candidateByUrl("articol-cu-abonament")).toMatchObject({ status: "queued", origin: "batch", rejection_reason: null });

    await set("status = 'rejected', rejection_reason = 'Motiv fictiv.'");
    const sent = aiRequests.length;
    expect(await review.importUrl(admin, url)).toMatchObject({ kind: "created", candidateId: id });
    expect(aiRequests.length).toBe(sent + 1);
    expect(await candidateByUrl("articol-cu-abonament")).toMatchObject({ status: "rejected", origin: "manual", reviewed_by: null });
    const { rows: audit } = await db.admin.query("select details->>'from' as origin_status from femicid.audit_logs where action = 'candidate.requeued' and entity_id = $1", [id]);
    expect(audit.filter((a) => a.origin_status === "rejected")).toHaveLength(2);
  }, 60_000);
});

describe("AI publishes on its own", () => {
  it("publishes a clear femicide verdict and adds a later report of it to the case", async () => {
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 5, ai_max_calls_per_run = 20");
    const first = await review.importUrl(admin, "https://stiri.fictiv.test/stiri/meci-fictiv");
    expect(first.kind).toBe("created");
    const a = await candidateByUrl("meci-fictiv");
    expect(a).toMatchObject({ status: "approved", reviewed_by: null });
    const { rows: cases } = await db.admin.query("select workflow_status, created_by, county_code from femicid.cases where id = $1", [a.case_id]);
    expect(cases[0]).toEqual({ workflow_status: "published", created_by: null, county_code: "IS" });
    const { rows: audit } = await db.admin.query(
      "select actor_id, actor_label from femicid.audit_logs where action = 'incident.published' and case_id = $1",
      [a.case_id],
    );
    expect(audit).toEqual([{ actor_id: null, actor_label: "Analiza AI (automat)" }]);
    expect((await queries.getCandidate(a.id))!.decidedByAi).toBe(true);

    await review.importUrl(admin, "https://arhiva.fictiv.test/eveniment/femeie-ucisa-de-concubin-in-satul-luna-fictiva-1001.html");
    const b = await candidateByUrl("luna-fictiva-1001");
    expect(b).toMatchObject({ status: "associated", reviewed_by: null, case_id: a.case_id });
    const { rows: links } = await db.admin.query("select count(*)::int as n from femicid.case_articles where case_id = $1", [a.case_id]);
    expect(links[0].n).toBe(2);

    // A report that resembles the case only weakly: the AI is asked, and says it is the same incident.
    const sent = aiRequests.length;
    await review.importUrl(admin, "https://stiri.fictiv.test/stiri/campionat-fictiv");
    expect(aiRequests.length).toBe(sent + 2);
    expect(JSON.stringify(aiRequests.at(-1)!.body.system)).toContain("one record per incident");
    expect(await candidateByUrl("campionat-fictiv")).toMatchObject({ status: "associated", reviewed_by: null, case_id: a.case_id });
  }, 60_000);

  it("asks about the county's cases before publishing a report whose details differ from all of them", async () => {
    const caseId = (await candidateByUrl("meci-fictiv")).case_id;
    const sent = aiRequests.length;
    await review.importUrl(admin, "https://stiri.fictiv.test/stiri/alta-versiune");
    expect(await candidateByUrl("alta-versiune")).toMatchObject({ status: "associated", reviewed_by: null, case_id: caseId });
    expect(aiRequests.length).toBe(sent + 2);
    // The comparison shows what the new article says, and what is stored about the case.
    const { messages } = aiRequests.at(-1)!.body as { messages: { content: string }[] };
    const prompt = messages[0].content;
    expect(prompt).toContain("  article: ");
    expect(prompt).toContain("Tragedie inventată, relatată cu alte detalii");
    expect(prompt).toContain("  address: https://stiri.fictiv.test/stiri/meci-fictiv");
    expect(prompt).toContain("  analysis: ");
  }, 60_000);

  it("never adds a report to a case first reported months before without asking the AI", async () => {
    await db.admin.query("begin");
    const { rows: article } = await db.admin.query(
      `insert into femicid.articles (url, title, publication_name, published_on)
       values ('https://stiri.fictiv.test/arhiva/mama-din-martie', 'Știre fictivă: Mamă ucisă de fiul ei în Orașul Fictiv de Sus', 'Gazeta Fictivă', '2026-03-08') returning id`,
    );
    const { rows: march } = await db.admin.query(
      `insert into femicid.cases (workflow_status, classification_status, primary_article_id, county_code, locality, perpetrator_relationship, victim_count, published_at)
       values ('published', 'meets_criteria', $1, 'VS', 'Orașul Fictiv de Sus', 'family_member', 1, now()) returning id`,
      [article[0].id],
    );
    await db.admin.query("insert into femicid.case_articles (case_id, article_id) values ($1, $2)", [march[0].id, article[0].id]);
    await db.admin.query("commit");

    const sent = aiRequests.length;
    await review.importUrl(admin, "https://stiri.fictiv.test/stiri/alta-mama-dupa-opt-luni");
    const later = await candidateByUrl("alta-mama-dupa-opt-luni");
    // The analysis, then the question whether it is the same killing (the fake model says no).
    expect(aiRequests.length).toBe(sent + 2);
    const { messages } = aiRequests.at(-1)!.body as { messages: { content: string }[] };
    expect(messages[0].content).toMatch(/<records>\nid: [^\n]*reported on: 2026-03-08/);
    expect(later).toMatchObject({ status: "approved", reviewed_by: null });
    expect(later.case_id).not.toBe(march[0].id);
  }, 60_000);

  it("publishes a killing first seen through its sentence, dated \"22 iunie anul trecut\"", async () => {
    await review.importUrl(admin, "https://stiri.fictiv.test/stiri/sentinta-dupa-un-an");
    const row = await candidateByUrl("sentinta-dupa-un-an");
    expect(row).toMatchObject({ status: "approved", reviewed_by: null });
    const { rows } = await db.admin.query("select workflow_status, incident_date, incident_date_precision from femicid.cases where id = $1", [row.case_id]);
    expect(rows[0]).toEqual({ workflow_status: "published", incident_date: "2025-06-22", incident_date_precision: "day" });
  }, 60_000);

  it("sends the articles only the rules sorted back to the AI on its own", async () => {
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 5, ai_max_calls_per_run = 20");
    await db.admin.query(
      "update femicid.candidate_articles set status = 'pending_review', extraction_method = 'heuristic', case_id = null where url like '%tentativa-oras-fictiv%'",
    );
    const summary = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, discover: false });
    const row = await candidateByUrl("tentativa-oras-fictiv");
    expect(row.extraction_method).toBe("anthropic");
    expect(["approved", "associated", "rejected"]).toContain(row.status);
    const { rows } = await db.admin.query("select log from femicid.ingestion_runs where id = $1", [summary.runId]);
    expect(JSON.stringify(rows[0].log)).toContain("trimise la analiza AI");
    expect(await review.aiReanalysisCount()).toBe(0);
  }, 120_000);

  it("analyses in parallel but turns two reports of one new incident into one case", async () => {
    for (const url of ["https://stiri.fictiv.test/stiri/paralel-satul-nou", "https://ziar.fictiv.test/actualitate/paralel-satul-nou"]) {
      await db.admin.query("insert into femicid.candidate_articles (origin, url, title) values ('manual', $1, $1)", [url]);
    }
    await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, discover: false });
    const { rows } = await db.admin.query(
      "select status, case_id from femicid.candidate_articles where url like '%paralel-satul-nou%' order by status",
    );
    expect(rows.map((r) => r.status)).toEqual(["approved", "associated"]);
    expect(rows[0].case_id).toBe(rows[1].case_id);
    const { rows: cases } = await db.admin.query("select count(*)::int as n from femicid.cases where county_code = 'CJ' and locality = 'Satul Fictiv Nou'");
    expect(cases[0].n).toBe(1);
  }, 120_000);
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

describe("cases on the list of Stop Femicidelor", () => {
  it("publishes one the AI rejected, after a new look at its article", async () => {
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 5, ai_max_calls_per_run = 20");
    const { id, url, status } = await candidateByUrl("articol-cu-abonament");
    expect(status).toBe("rejected");
    const result = await review.importListed(admin, `${url}\nnu-este-o-adresa`);
    expect(result).toMatchObject({ published: 0, restored: 0, queued: 1, refused: [] });
    expect(result.invalid).toHaveLength(1);

    await pipeline.runSync({ trigger: "import", triggeredBy: admin.userId, candidateIds: [id] });
    const row = await candidateByUrl("articol-cu-abonament");
    expect(row).toMatchObject({ status: "approved", reviewed_by: null });
    // The analysis keeps the AI's reason and says why the case is published all the same.
    expect(row.extraction.classification_reason).toBe(NOT_RELEVANT.classification_reason);
    expect(JSON.stringify(row.extraction.notes)).toContain("lista Stop Femicidelor");
    const { rows } = await db.admin.query(
      `select c.workflow_status, (select count(*)::int from femicid.audit_logs l where l.case_id = c.id and l.action = 'case.listed') as marks
         from femicid.cases c where c.id = $1`,
      [row.case_id],
    );
    expect(rows[0]).toEqual({ workflow_status: "published", marks: 1 });
    expect(await review.importListed(admin, url)).toMatchObject({ published: 1, restored: 0, queued: 0 });
  }, 60_000);

  it("publishes one whose attack is older than the covered period, with the date of the article", async () => {
    await db.admin.query("update femicid.dataset_settings set coverage_start = '2026-01-01'");
    try {
      const url = "https://stiri.fictiv.test/stiri/deces-dupa-doua-luni";
      await review.importUrl(admin, url);
      expect(await candidateByUrl("deces-dupa-doua-luni")).toMatchObject({ status: "rejected", rejection_reason: expect.stringContaining("înainte de perioada acoperită") });

      expect(await review.importListed(admin, url)).toMatchObject({ queued: 1 });
      await pipeline.runSync({ trigger: "import", triggeredBy: admin.userId, candidateIds: [(await candidateByUrl("deces-dupa-doua-luni")).id] });
      const row = await candidateByUrl("deces-dupa-doua-luni");
      expect(row).toMatchObject({ status: "approved", reviewed_by: null });
      expect(JSON.stringify(row.extraction.notes)).toContain("2025-12-27");
      const { rows } = await db.admin.query("select workflow_status, county_code, incident_date from femicid.cases where id = $1", [row.case_id]);
      expect(rows[0]).toEqual({ workflow_status: "published", county_code: "GJ", incident_date: null });
    } finally {
      await db.admin.query("update femicid.dataset_settings set coverage_start = null");
    }
  }, 60_000);
});
