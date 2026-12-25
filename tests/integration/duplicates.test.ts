import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

/**
 * The AI duplicate check among published cases, against a throwaway database
 * and a fake LLM endpoint (no external requests, no API charges). Every case
 * and publication is fictional.
 */

let db: TestDatabase;
let admin: AdminUser;
let fakeAi: Server;
let duplicates: typeof import("@/lib/ingestion/case-duplicates");
let pool: typeof import("@/lib/db/pool");
const prompts: string[] = [];
let broken = false;

/** Groups every record whose headline says "Dublură", plus an id that does not exist. */
function fakeGroups(prompt: string) {
  const ids = [...prompt.matchAll(/^id: (R\d+); headline: ([^;]*);/gm)].filter((m) => m[2].includes("Dublură")).map((m) => m[1]);
  return { groups: ids.length > 1 ? [{ ids: [...ids, "R999"], reason: "Același caz, simulat." }] : [] };
}

beforeAll(async () => {
  db = await createTestDatabase();
  fakeAi = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const prompt: string = JSON.parse(raw).messages[0].content;
      prompts.push(prompt);
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: broken ? "nu este JSON" : JSON.stringify(fakeGroups(prompt)) }],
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
    FEMICID_SOURCE_RANKING: "ziar.fictiv.test, stiri.fictiv.test",
  });
  duplicates = await import("@/lib/ingestion/case-duplicates");
  pool = await import("@/lib/db/pool");
  admin = await createAdministrator(db, "admin");
}, 60_000);

afterAll(async () => {
  delete process.env.FEMICID_SOURCE_RANKING;
  await pool?.getPool().end();
  await db?.drop();
  await new Promise((r) => fakeAi?.close(r));
});

async function article(url: string, title: string, publishedOn: string): Promise<string> {
  const { rows } = await db.admin.query(
    "insert into femicid.articles (url, title, publication_name, published_on) values ($1, $2, 'Publicație fictivă', $3) returning id",
    [url, title, publishedOn],
  );
  return rows[0].id;
}

async function publishedCase(c: { title: string; url: string; on: string; county?: string; locality?: string; date?: string }): Promise<string> {
  const articleId = await article(c.url, c.title, c.on);
  await db.admin.query("begin");
  const { rows } = await db.admin.query(
    `insert into femicid.cases (workflow_status, classification_status, primary_article_id, county_code, locality, incident_date, incident_date_precision, victim_count, published_at)
     values ('published', 'meets_criteria', $1, $2, $3, $4, $5, 1, now()) returning id`,
    [articleId, c.county ?? null, c.locality ?? null, c.date ?? null, c.date ? "day" : null],
  );
  await db.admin.query("insert into femicid.case_articles (case_id, article_id) values ($1, $2)", [rows[0].id, articleId]);
  await db.admin.query("commit");
  return rows[0].id;
}

const caseRow = async (id: string) =>
  (
    await db.admin.query(
      `select c.workflow_status, c.merged_into_id, c.county_code, c.locality, c.incident_date, a.url as source
         from femicid.cases c left join femicid.articles a on a.id = c.primary_article_id where c.id = $1`,
      [id],
    )
  ).rows[0];

describe("AI duplicate check among published cases", () => {
  let first: string, best: string, other: string, noCounty: string, elsewhere: string;

  it("refuses to run without an AI budget", async () => {
    await expect(duplicates.checkPublishedDuplicates(admin)).rejects.toThrow(/Bugetul lunar/);
    expect(prompts).toHaveLength(0);
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 5");
  });

  it("keeps one case per incident, with the most trusted publication", async () => {
    first = await publishedCase({ title: "Dublură fictivă: femeie ucisă de soț", url: "https://stiri.fictiv.test/dublura-1", on: "2026-11-02", county: "CJ", locality: "Satul Dublat", date: "2026-11-02" });
    best = await publishedCase({ title: "Dublură fictivă: soțul a fost arestat", url: "https://ziar.fictiv.test/dublura-2", on: "2026-11-04", county: "CJ" });
    other = await publishedCase({ title: "Alt caz fictiv din Cluj", url: "https://stiri.fictiv.test/alt-caz", on: "2026-10-01", county: "CJ", date: "2026-10-01" });
    noCounty = await publishedCase({ title: "Dublură fictivă fără județ", url: "https://altul.fictiv.test/dublura-3", on: "2026-11-05" });
    elsewhere = await publishedCase({ title: "Caz fictiv singur în județ", url: "https://stiri.fictiv.test/singur", on: "2025-03-01", county: "IS", date: "2025-03-01" });
    // An existing case shown with a less trusted source than another of its articles.
    const better = await article("https://ziar.fictiv.test/alt-caz", "Alt caz fictiv, relatat de ziar", "2026-10-03");
    await db.admin.query("insert into femicid.case_articles (case_id, article_id) values ($1, $2)", [other, better]);

    const result = await duplicates.checkPublishedDuplicates(admin);
    expect(result).toMatchObject({ status: "succeeded", casesMerged: 2, primariesChanged: 1, aiCalls: 2, publicChanged: true });

    expect(await caseRow(first)).toMatchObject({ workflow_status: "merged", merged_into_id: best });
    expect(await caseRow(noCounty)).toMatchObject({ workflow_status: "merged", merged_into_id: best });
    // The kept case learns what it did not know from the merged one.
    expect(await caseRow(best)).toEqual({
      workflow_status: "published",
      merged_into_id: null,
      county_code: "CJ",
      locality: "Satul Dublat",
      incident_date: "2026-11-02",
      source: "https://ziar.fictiv.test/dublura-2",
    });
    expect(await caseRow(other)).toMatchObject({ workflow_status: "published", source: "https://ziar.fictiv.test/alt-caz" });
    expect(await caseRow(elsewhere)).toMatchObject({ workflow_status: "published" });

    const { rows: audit } = await db.admin.query("select actor_label, details from femicid.audit_logs where action = 'case.merged'");
    expect(audit).toHaveLength(2);
    expect(audit[0].actor_label).toBe("Analiza AI (automat)");
    expect(audit[0].details).toMatchObject({ into: best, reason: "Același caz, simulat." });
    const { rows: runs } = await db.admin.query("select status, ai_calls, log from femicid.ingestion_runs order by started_at desc limit 1");
    expect(runs[0]).toMatchObject({ status: "succeeded", ai_calls: 2 });
    expect(JSON.stringify(runs[0].log)).toContain("Cazuri unite: 2");
    const { rows: usage } = await db.admin.query("select count(*)::int as n from femicid.ai_usage where outcome = 'ok'");
    expect(usage[0].n).toBe(2);
  });

  it("does not send the exact database ids, nor counties with a single case", () => {
    expect(prompts.join("\n")).not.toContain(best);
    expect(prompts.filter((p) => p.includes("Caz fictiv singur în județ"))).toHaveLength(0);
  });

  it("asks again only about counties that changed", async () => {
    await duplicates.checkPublishedDuplicates(admin); // Cluj changed through the merges.
    const sent = prompts.length;
    const again = await duplicates.checkPublishedDuplicates(admin);
    expect(prompts).toHaveLength(sent);
    expect(again).toMatchObject({ status: "succeeded", casesMerged: 0, aiCalls: 0, publicChanged: false });
  });

  it("changes nothing and asks again next time when the answer is unusable", async () => {
    const late = await publishedCase({ title: "Dublură fictivă târzie", url: "https://stiri.fictiv.test/dublura-4", on: "2026-11-09", county: "CJ" });
    broken = true;
    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "partial", casesMerged: 0 });
    expect(await caseRow(late)).toMatchObject({ workflow_status: "published" });
    broken = false;
    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "succeeded", casesMerged: 1 });
    expect(await caseRow(late)).toMatchObject({ workflow_status: "merged", merged_into_id: best });
  });

  it("leaves the remaining groups for the next press when time runs out", async () => {
    await publishedCase({ title: "Caz fictiv nou", url: "https://stiri.fictiv.test/nou", on: "2026-11-10", county: "CJ" });
    const sent = prompts.length;
    expect(await duplicates.checkPublishedDuplicates(admin, { maxMs: -1 })).toMatchObject({ status: "partial", aiCalls: 0 });
    expect(prompts).toHaveLength(sent);
  });
});
