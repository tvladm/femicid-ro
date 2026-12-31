import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { hostMap, startNewsServer, type NewsServer } from "../fixtures/news-site";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

/**
 * Undoing merges: the second look at merges between reports that are months
 * apart, and the administrator's button. Throwaway database, fake LLM
 * endpoint; every case, headline and publication is fictional.
 */

let db: TestDatabase;
let admin: AdminUser;
let fakeAi: Server;
let news: NewsServer;
let pipeline: typeof import("@/lib/ingestion/pipeline");
let duplicates: typeof import("@/lib/ingestion/case-duplicates");
let cases: typeof import("@/lib/admin/cases");
let types: typeof import("@/lib/auth/types");
let pool: typeof import("@/lib/db/pool");
let auditLog: typeof import("@/lib/admin/audit");
const comparisons: string[] = [];

/** Compared alone, only a report about the trial is the same incident; the duplicate check would group everything. */
function answerTo(text: string) {
  if (text.startsWith("<report>")) {
    comparisons.push(text);
    return { same_incident_id: /^id: report; headline: [^;]*proces/m.test(text) ? "R1" : null, reason: "Explicație simulată." };
  }
  if (text.includes("femicide by the definition")) return { verdict: "femicide", basis: "family", women_ages: [], reason: "Simulat." };
  const ids = [...text.matchAll(/^id: (R\d+);/gm)].map((m) => m[1]);
  return { groups: ids.length > 1 ? [{ ids, reason: "Simulat.", keep: "A1", keep_reason: "Simulat." }] : [] };
}

beforeAll(async () => {
  db = await createTestDatabase();
  news = await startNewsServer();
  fakeAi = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const text: string = JSON.parse(raw).messages[0].content;
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: JSON.stringify(answerTo(text)) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 2000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        }),
      );
    });
  });
  await new Promise<void>((r) => fakeAi.listen(0, "127.0.0.1", r));
  const address = fakeAi.address();
  Object.assign(process.env, {
    DATABASE_URL: db.appUrl,
    FEMICID_DATA_SOURCE: "database-demo",
    FEMICID_AI_PROVIDER: "anthropic",
    ANTHROPIC_API_KEY: "test-key-not-real",
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`,
    FEMICID_TEST_FETCH_HOSTS: hostMap(news.port),
  });
  pipeline = await import("@/lib/ingestion/pipeline");
  duplicates = await import("@/lib/ingestion/case-duplicates");
  cases = await import("@/lib/admin/cases");
  types = await import("@/lib/auth/types");
  pool = await import("@/lib/db/pool");
  auditLog = await import("@/lib/admin/audit");
  admin = await createAdministrator(db, "admin");
  await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 5, min_host_interval_seconds = 1");
}, 60_000);

afterAll(async () => {
  await pool?.getPool().end();
  await db?.drop();
  await news?.close();
  await new Promise((r) => fakeAi?.close(r));
});

let n = 0;
async function publishedCase(title: string, on: string, o: { url?: string; locality?: string; date?: string; county?: string | null } = {}): Promise<string> {
  await db.admin.query("begin");
  const { rows: a } = await db.admin.query(
    "insert into femicid.articles (url, title, publication_name, published_on) values ($1, $2, 'Publicație fictivă', $3) returning id",
    [o.url ?? `https://stiri.fictiv.test/unire-${++n}`, title, on],
  );
  const { rows } = await db.admin.query(
    `insert into femicid.cases (workflow_status, classification_status, primary_article_id, county_code, locality, incident_date, incident_date_precision, victim_count, published_at)
     values ('published', 'meets_criteria', $1, $5, $2, $3, $4, 1, now()) returning id`,
    [a[0].id, o.locality ?? null, o.date ?? null, o.date ? "day" : null, o.county === undefined ? "SV" : o.county],
  );
  await db.admin.query("insert into femicid.case_articles (case_id, article_id) values ($1, $2)", [rows[0].id, a[0].id]);
  await db.admin.query("commit");
  return rows[0].id;
}

/** Merges as the duplicate check does, with the facts the kept case took from the merged one. */
async function mergeByAi(sourceId: string, targetId: string, fill: Record<string, [column: string, value: string]> = {}) {
  await pool.withTransaction(async (tx) => {
    const context = { method: "ai_duplicate_check", reason: "Simulat." };
    const source = (await cases.lockCaseIn(tx, sourceId))!;
    const target = (await cases.lockCaseIn(tx, targetId))!;
    const entries = Object.entries(fill);
    if (entries.length) {
      const columns = entries.map(([, [column]], i) => `${column} = $${i + 2}`).join(", ");
      await tx.query(`update femicid.cases set ${columns} where id = $1`, [targetId, ...entries.map(([, [, value]]) => value)]);
      await auditLog.writeAudit(
        tx,
        { userId: null, label: types.actorLabel(types.AI_ACTOR) },
        {
          action: "case.updated",
          entityType: "case",
          entityId: targetId,
          caseId: targetId,
          details: { changes: Object.fromEntries(entries.map(([field, [, to]]) => [field, { from: null, to }])), ...context },
        },
      );
    }
    await cases.mergeLockedCases(tx, types.AI_ACTOR, source, target, context);
  });
}

const caseRow = async (id: string) =>
  (
    await db.admin.query(
      `select c.workflow_status as status, c.merged_into_id as kept, c.locality, c.incident_date as date, c.version, c.county_code as county,
              (select a.title from femicid.articles a where a.id = c.primary_article_id) as source,
              (select count(*)::int from femicid.case_articles ca where ca.case_id = c.id) as articles
         from femicid.cases c where c.id = $1`,
      [id],
    )
  ).rows[0];
const actions = async (id: string) =>
  (await db.admin.query("select action from femicid.audit_logs where case_id = $1 order by id", [id])).rows.map((r) => r.action);
const run = async () => {
  const result = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, discover: false });
  return JSON.stringify((await db.admin.query("select log from femicid.ingestion_runs where id = $1", [result.runId])).rows[0].log);
};

describe("merges between distant reports", () => {
  let march: string, november: string, trial: string, sameWeek: string;

  it("separates another killing, keeps the report about the trial, and does not ask about close reports", async () => {
    march = await publishedCase("Mamă fictivă ucisă de fiu, primul caz", "2026-03-08", { url: "https://stiri.fictiv.test/stiri/femeie-ucisa-valea-fictiva" });
    november = await publishedCase("Mamă fictivă ucisă de fiu, alt caz", "2026-11-29", { locality: "Orașul Fictiv", date: "2026-11-28" });
    trial = await publishedCase("Începe un proces fictiv pentru uciderea mamei", "2026-06-20");
    sameWeek = await publishedCase("Mamă fictivă ucisă, a doua relatare", "2026-03-10");
    await mergeByAi(sameWeek, march);
    await mergeByAi(trial, march);
    await mergeByAi(november, march, {
      locality: ["locality", "Orașul Fictiv"],
      incidentDate: ["incident_date", "2026-11-28"],
      incidentDatePrecision: ["incident_date_precision", "day"],
    });
    expect(await caseRow(march)).toMatchObject({ articles: 4, date: "2026-11-28" });

    expect(await run()).toContain("2 verificate din nou, 1 separate, 0 rămase");
    expect(comparisons).toHaveLength(2);
    // The question shows the kept case without the date and place it took from the other killing.
    const asked = comparisons.find((c) => c.includes("alt caz"))!;
    expect(asked).toMatch(/id: report; [^\n]*incident date: 2026-11-28; locality: Orașul Fictiv;/);
    expect(asked).toMatch(/id: R1; [^\n]*incident date: unknown; locality: unknown;/);
    expect(await caseRow(november)).toMatchObject({ status: "published", kept: null, source: "Mamă fictivă ucisă de fiu, alt caz", articles: 1, date: "2026-11-28" });
    // The kept case no longer has the facts it took from the other killing.
    expect(await caseRow(march)).toMatchObject({ status: "published", articles: 3, date: null, locality: null, source: "Mamă fictivă ucisă de fiu, primul caz" });
    expect(await caseRow(trial)).toMatchObject({ status: "merged", kept: march });
    expect(await caseRow(sameWeek)).toMatchObject({ status: "merged", kept: march });
    expect(await actions(november)).toContain("case.unmerged");
    expect(await actions(trial)).toContain("case.merge_confirmed");
    // The AI's reason is kept with both answers.
    for (const [id, action] of [[november, "case.unmerged"], [trial, "case.merge_confirmed"]]) {
      const { rows } = await db.admin.query("select details->>'reason' as reason from femicid.audit_logs where case_id = $1 and action = $2", [id, action]);
      expect(rows).toEqual([{ reason: "Explicație simulată." }]);
    }
  }, 60_000);

  it("looks at each merge once, and the duplicate check never merges the two again", async () => {
    const asked = comparisons.length;
    expect(await run()).not.toContain("verificate din nou");
    expect(comparisons).toHaveLength(asked);
    const check = await duplicates.checkPublishedDuplicates(admin);
    expect(check.aiCalls).toBeGreaterThan(0);
    expect(check.casesMerged).toBe(0);
    expect((await caseRow(november)).status).toBe("published");
  }, 60_000);

  it("lets an administrator separate a merged case, even after the kept one was merged further", async () => {
    const last = await publishedCase("Caz fictiv final", "2026-03-09");
    await mergeByAi(march, last);
    const { version } = await caseRow(sameWeek);
    await expect(cases.unmergeCase(admin, sameWeek, version + 1)).rejects.toThrow(/modificat între timp/);
    expect(await cases.unmergeCase(admin, sameWeek, version)).toMatchObject({ caseId: sameWeek, publicChanged: true });
    expect(await caseRow(sameWeek)).toMatchObject({ status: "published", kept: null, articles: 1, source: "Mamă fictivă ucisă, a doua relatare" });
    expect(await caseRow(last)).toMatchObject({ articles: 3 });
    await expect(cases.unmergeCase(admin, sameWeek, version + 1)).rejects.toThrow(/nu este unit/);
  });

  it("does not take a merge as right when its articles could not be read", async () => {
    // Neither address exists on the fictional site.
    const early = await publishedCase("Mamă fictivă ucisă de fiu, articole de negăsit", "2026-02-01");
    const late = await publishedCase("Altă mamă fictivă ucisă de fiu, articole de negăsit", "2026-10-01");
    await mergeByAi(late, early);
    const asked = comparisons.length;
    expect(await run()).toContain("0 verificate din nou, 0 separate, 0 rămase, 1 cu articole care nu s-au putut citi");
    expect(comparisons).toHaveLength(asked);
    expect(await caseRow(late)).toMatchObject({ status: "merged", kept: early });
    expect(await actions(late)).toContain("case.merge_unread");
    expect(await actions(late)).not.toContain("case.merge_confirmed");
    // Not again on the same day.
    expect(await run()).not.toContain("verificate din nou");
  }, 60_000);

  it("asks again about a merge an earlier version took as right without reading the articles", async () => {
    const early = await publishedCase("Mamă fictivă ucisă de fiu în iarnă", "2026-01-05", { url: "https://stiri.fictiv.test/stiri/femeie-ucisa-valea-fictiva?an=3" });
    const late = await publishedCase("Altă mamă fictivă ucisă de fiu, toamna", "2026-10-05");
    await mergeByAi(late, early);
    await db.admin.query(
      `insert into femicid.audit_logs (actor_label, action, entity_type, entity_id, case_id, details)
       values ('Analiza AI (automat)', 'case.merge_confirmed', 'case', $1::text, $1::uuid, '{"method": "distant_merge_check", "sameIncident": false}')`,
      [late],
    );
    expect(await run()).toContain("1 verificate din nou, 1 separate");
    expect(await caseRow(late)).toMatchObject({ status: "published", kept: null });
  }, 60_000);

  it("gives a separated case the county of the city its article names, also when it was separated earlier", async () => {
    const spring = await publishedCase("Mamă fictivă ucisă de fiu la Timișoara", "2026-03-15", { county: "TM", locality: "Timișoara", url: "https://stiri.fictiv.test/stiri/femeie-ucisa-valea-fictiva?an=2" });
    const autumn = await publishedCase("Altă mamă fictivă ucisă la Timișoara", "2026-11-29", { county: null, locality: "Timișoara" });
    await mergeByAi(autumn, spring);
    expect(await run()).toContain("1 separate");
    expect(await caseRow(autumn)).toMatchObject({ status: "published", county: "TM" });

    // Separated by an earlier version, which left it without a county.
    await db.admin.query("update femicid.cases set county_code = null where id = $1", [autumn]);
    expect(await run()).toContain("Județ completat la cazurile separate: 1 caz.");
    expect(await caseRow(autumn)).toMatchObject({ status: "published", county: "TM" });
  }, 60_000);
});
