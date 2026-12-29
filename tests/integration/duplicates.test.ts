import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { hostMap, startNewsServer, type NewsServer } from "../fixtures/news-site";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

/**
 * The AI duplicate check among published cases, against a throwaway database
 * and a fake LLM endpoint (no external requests, no API charges). Every case
 * and publication is fictional, and the articles come from a fictional site.
 */

let db: TestDatabase;
let admin: AdminUser;
let fakeAi: Server;
let news: NewsServer;
let duplicates: typeof import("@/lib/ingestion/case-duplicates");
let pool: typeof import("@/lib/db/pool");
const prompts: { step: "proposal" | "decision"; effort: string; text: string }[] = [];
let broken = false;
/** How many of the next requests are refused because of the rate limit. */
let rateLimited = 0;

/**
 * The fake model. It proposes, and then groups, every record whose headline
 * says "Dublură", plus an id that does not exist. It overlooks the reports
 * about "Valea Fictivă" when proposing, and recognizes them when deciding,
 * only from the text of their articles. When deciding, it keeps the article
 * whose headline says "Relatarea potrivită", or answers a label that does not exist.
 */
function fakeGroups(prompt: string, step: "proposal" | "decision") {
  const records = prompt.split(/^(?=id: R\d+;)/m).filter((r) => r.startsWith("id: R"));
  const idsOf = (test: (r: string) => boolean) => records.filter(test).map((r) => /^id: (R\d+)/.exec(r)![1]);
  const doubles = idsOf((r) => /^id: R\d+; headline: [^;]*Dublură/.test(r));
  const valley = step === "decision" ? idsOf((r) => /^ {4}text: .*3 decembrie 2026/m.test(r)) : [];
  const chosen = /^ {2}article (A\d+): .*headline: [^;]*Relatarea potrivită/m.exec(prompt)?.[1] ?? "A99";
  const choice = step === "decision" ? { keep: chosen, keep_reason: "Descrie cel mai clar crima, simulat." } : {};
  return {
    groups: [
      ...(doubles.length > 1 ? [{ ids: [...doubles, "R999"], reason: "Același caz, simulat.", ...choice }] : []),
      ...(valley.length > 1 ? [{ ids: valley, reason: "Aceeași crimă, după textul articolelor.", ...choice }] : []),
    ],
  };
}

beforeAll(async () => {
  db = await createTestDatabase();
  news = await startNewsServer();
  fakeAi = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (rateLimited > 0) {
        rateLimited--;
        res.writeHead(429, { "content-type": "application/json", "retry-after-ms": "20" }).end(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "simulat" } }));
        return;
      }
      const body = JSON.parse(raw);
      const text: string = body.messages[0].content;
      const step = JSON.stringify(body.system).includes("first selection") ? "proposal" : "decision";
      prompts.push({ step, effort: body.output_config.effort, text });
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: broken ? "nu este JSON" : JSON.stringify(fakeGroups(text, step)) }],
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
  await news?.close();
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
    await db.admin.query("update femicid.ingestion_settings set ai_monthly_budget_usd = 5, min_host_interval_seconds = 1");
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
    expect(result).toMatchObject({ status: "succeeded", casesMerged: 2, primariesChanged: 1, aiCalls: 5, publicChanged: true });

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
    expect(runs[0]).toMatchObject({ status: "succeeded", ai_calls: 5 });
    expect(JSON.stringify(runs[0].log)).toContain("Cazuri unite: 2");
    const { rows: usage } = await db.admin.query("select count(*)::int as n from femicid.ai_usage where outcome = 'ok'");
    expect(usage[0].n).toBe(5);
    // Cluj, the cases without a county and all cases at once; what they find is decided with more effort, once.
    expect(prompts.map((p) => `${p.step} ${p.effort}`).sort()).toEqual(["decision high", "decision high", "proposal medium", "proposal medium", "proposal medium"]);
  });

  it("does not send the exact database ids, and asks about a county with a single case only among all cases", () => {
    expect(prompts.map((p) => p.text).join("\n")).not.toContain(best);
    const single = prompts.filter((p) => p.text.includes("Caz fictiv singur în județ"));
    expect(single).toHaveLength(1);
    expect(single[0]).toMatchObject({ step: "proposal" });
    expect(single[0].text).toContain("Alt caz fictiv din Cluj");
  });

  it("asks again only about counties that changed", async () => {
    await duplicates.checkPublishedDuplicates(admin); // Cluj changed through the merges.
    const sent = prompts.length;
    const again = await duplicates.checkPublishedDuplicates(admin);
    expect(prompts).toHaveLength(sent);
    expect(again).toMatchObject({ status: "succeeded", casesMerged: 0, aiCalls: 0, publicChanged: false });
  });

  it("asks about everything again after the methodology changed", async () => {
    await db.admin.query("alter table femicid.audit_logs disable trigger user");
    await db.admin.query("update femicid.audit_logs set details = details - 'methodology' where action = 'duplicates.checked'");
    await db.admin.query("alter table femicid.audit_logs enable trigger user");
    const sent = prompts.length;
    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "succeeded", casesMerged: 0 });
    expect(prompts.length).toBeGreaterThan(sent);
  });

  it("reads the articles from their addresses to settle reports whose facts disagree", async () => {
    // One killing, told differently: another village, age, relationship and date.
    const one = await publishedCase({ title: "Tragedie inventată într-o locuință", url: "https://stiri.fictiv.test/stiri/femeie-ucisa-valea-fictiva", on: "2026-12-04", county: "SV", locality: "Satul de Sus" });
    const two = await publishedCase({ title: "Femeie fictivă găsită fără viață", url: "https://ziar.fictiv.test/actualitate/valea-fictiva", on: "2026-12-06", county: "SV", locality: "Comuna Alta" });
    // Reported at the same time, but its page may not be read (robots.txt), and nothing says it is the same.
    const three = await publishedCase({ title: "Alt caz inventat din același județ", url: "https://stiri.fictiv.test/privat/articol-interzis", on: "2026-12-05", county: "SV" });
    const sent = prompts.length;
    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "succeeded", casesMerged: 1 });

    expect(await caseRow(one)).toMatchObject({ workflow_status: "merged", merged_into_id: two });
    expect(await caseRow(three)).toMatchObject({ workflow_status: "published" });
    const proposal = prompts.slice(sent).find((p) => p.step === "proposal")!;
    const decisions = prompts.slice(sent).filter((p) => p.step === "decision");
    // The pass over all cases finds nothing that was not already decided with the county.
    expect(decisions).toHaveLength(1);
    const [decision] = decisions;
    expect(proposal.text).not.toMatch(/^ {4}text: /m);
    expect(decision.text.match(/^ {4}text: /gm)).toHaveLength(2);
    expect(decision.text.match(/^ {2}article A\d+: /gm)).toHaveLength(3);
    expect(news.requests).toContain("stiri.fictiv.test /stiri/femeie-ucisa-valea-fictiva");
    expect(news.requests).not.toContain("stiri.fictiv.test /privat/articol-interzis");
    // The text was only used for the comparison: nothing of it is stored.
    const { rows } = await db.admin.query("select log::text as log from femicid.ingestion_runs order by started_at desc limit 1");
    expect(rows[0].log).toContain("articole recitite: 2");
    expect(rows[0].log).not.toContain("potrivit polițiștilor");
  }, 60_000);

  it("finds one killing filed under two counties, and keeps the article the AI chose", async () => {
    const trusted = await publishedCase({ title: "Dublură fictivă despre proces", url: "https://ziar.fictiv.test/proces", on: "2025-09-20", county: "BT" });
    const clear = await publishedCase({ title: "Dublură fictivă. Relatarea potrivită", url: "https://altul.fictiv.test/crima", on: "2025-06-02", county: "NT", date: "2025-06-01" });
    const third = await publishedCase({ title: "Dublură fictivă: reacții", url: "https://stiri.fictiv.test/reactii", on: "2025-06-05", county: "NT" });
    // Only these are under test: the case kept earlier is also a "Dublură" for the fake model.
    await db.admin.query("update femicid.cases set workflow_status = 'unpublished' where id = $1", [best]);

    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "succeeded", casesMerged: 2 });
    expect(await caseRow(trusted)).toMatchObject({ workflow_status: "merged", merged_into_id: clear });
    expect(await caseRow(third)).toMatchObject({ workflow_status: "merged", merged_into_id: clear });
    // Not the first publication in the order of trust, but the one the AI chose.
    expect(await caseRow(clear)).toMatchObject({ workflow_status: "published", source: "https://altul.fictiv.test/crima", county_code: "NT" });
    const { rows: audit } = await db.admin.query("select actor_label, details from femicid.audit_logs where action = 'case.source_chosen' and case_id = $1 order by id desc limit 1", [clear]);
    expect(audit[0]).toMatchObject({ actor_label: "Analiza AI (automat)", details: { url: "https://altul.fictiv.test/crima", reason: "Descrie cel mai clar crima, simulat." } });
    const { rows: runs } = await db.admin.query("select log::text as log from femicid.ingestion_runs order by started_at desc limit 1");
    expect(runs[0].log).toContain("(altul.fictiv.test), ales de AI: Descrie cel mai clar crima, simulat.");

    // The choice lasts: pressing again does not put the most trusted publication back.
    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "succeeded", casesMerged: 0, primariesChanged: 0 });
    expect(await caseRow(clear)).toMatchObject({ source: "https://altul.fictiv.test/crima" });
    await db.admin.query("update femicid.cases set workflow_status = 'published' where id = $1", [best]);
    await db.admin.query("update femicid.cases set workflow_status = 'unpublished' where id = $1", [clear]);
  }, 60_000);

  it("keeps the article an administrator chose, whatever the ranking and the AI say", async () => {
    const cases = await import("@/lib/admin/cases");
    const mine = await publishedCase({ title: "Caz ales de administrator, fictiv", url: "https://ziar.fictiv.test/al-meu", on: "2025-02-01", county: "TL", date: "2025-02-01" });
    const chosen = await article("https://altul.fictiv.test/ales", "Dublură fictivă aleasă de administrator", "2025-02-02");
    await db.admin.query("insert into femicid.case_articles (case_id, article_id) values ($1, $2)", [mine, chosen]);
    await cases.setPrimaryArticle(admin, mine, chosen);
    const twin = await publishedCase({ title: "Dublură fictivă. Relatarea potrivită", url: "https://stiri.fictiv.test/geaman", on: "2025-02-03", county: "TL", date: "2025-02-01" });
    await db.admin.query("update femicid.cases set workflow_status = 'unpublished' where id = $1", [best]);

    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "succeeded", casesMerged: 1, primariesChanged: 0 });
    expect(await caseRow(twin)).toMatchObject({ workflow_status: "merged", merged_into_id: mine });
    expect(await caseRow(mine)).toMatchObject({ workflow_status: "published", source: "https://altul.fictiv.test/ales" });
    await db.admin.query("update femicid.cases set workflow_status = 'published' where id = $1", [best]);
    await db.admin.query("update femicid.cases set workflow_status = 'unpublished' where id = $1", [mine]);
  }, 60_000);

  it("changes nothing and asks again next time when the answer is unusable", async () => {
    const late = await publishedCase({ title: "Dublură fictivă târzie", url: "https://stiri.fictiv.test/dublura-4", on: "2026-11-09", county: "CJ" });
    broken = true;
    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "partial", casesMerged: 0 });
    expect(await caseRow(late)).toMatchObject({ workflow_status: "published" });
    broken = false;
    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "succeeded", casesMerged: 1 });
    expect(await caseRow(late)).toMatchObject({ workflow_status: "merged", merged_into_id: best });
  });

  it("waits and asks again when the API's rate limit is reached, and never loses the rest of the check", async () => {
    await publishedCase({ title: "Caz fictiv sub limită", url: "https://stiri.fictiv.test/limita", on: "2025-06-01", county: "CJ", date: "2025-06-01" });
    rateLimited = 3; // fewer than the retries of one request
    expect(await duplicates.checkPublishedDuplicates(admin)).toMatchObject({ status: "succeeded" });
    await publishedCase({ title: "Alt caz fictiv sub limită", url: "https://stiri.fictiv.test/limita-2", on: "2025-08-01", county: "CJ", date: "2025-08-01" });
    rateLimited = 1_000;
    const limited = await duplicates.checkPublishedDuplicates(admin);
    rateLimited = 0;
    expect(limited).toMatchObject({ status: "partial", casesMerged: 0 });
    expect(limited.message).toContain("apăsați din nou");
    expect(limited.message).not.toContain("Oprire:");
  }, 60_000);

  it("leaves the remaining groups for the next press when time runs out", async () => {
    await publishedCase({ title: "Caz fictiv nou", url: "https://stiri.fictiv.test/nou", on: "2026-11-10", county: "CJ" });
    const sent = prompts.length;
    expect(await duplicates.checkPublishedDuplicates(admin, { maxMs: -1 })).toMatchObject({ status: "partial", aiCalls: 0 });
    expect(prompts).toHaveLength(sent);
  });
});
