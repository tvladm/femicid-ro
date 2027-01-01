import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { hostMap, startNewsServer, type NewsServer } from "../fixtures/news-site";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

/**
 * The check of published cases against the published definition, in ordinary
 * runs, against a throwaway database and a fake LLM endpoint (no external
 * requests, no API charges). Every case, headline and publication is fictional.
 */

let db: TestDatabase;
let admin: AdminUser;
let fakeAi: Server;
let news: NewsServer;
let pipeline: typeof import("@/lib/ingestion/pipeline");
let cases: typeof import("@/lib/admin/cases");
let corrections: typeof import("@/lib/ingestion/corrections");
let review: typeof import("@/lib/ingestion/review");
let types: typeof import("@/lib/auth/types");
let pool: typeof import("@/lib/db/pool");
const prompts: string[] = [];
let broken = false;

/** The fake verdict follows a word in the fictional headline. */
function verdictOf(prompt: string) {
  const title = /^id: R1; headline: ([^;]*)/m.exec(prompt)?.[1] ?? "";
  const answer = (verdict: string, basis: string, women_ages: (number | null)[] = []) => ({ verdict, basis, women_ages, reason: "Explicație simulată." });
  if (title.includes("vecin")) return answer("not_femicide", "none");
  if (title.includes("fără criteriu")) return answer("femicide", "none");
  if (title.includes("neclar")) return answer("unclear", "none");
  if (title.includes("familie")) return answer("femicide", "family", [52]);
  return answer("femicide", "partner", [34]);
}

beforeAll(async () => {
  db = await createTestDatabase();
  news = await startNewsServer();
  fakeAi = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const text: string = JSON.parse(raw).messages[0].content;
      prompts.push(text);
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: broken ? "nu este JSON" : JSON.stringify(verdictOf(text)) }],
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
  cases = await import("@/lib/admin/cases");
  corrections = await import("@/lib/ingestion/corrections");
  review = await import("@/lib/ingestion/review");
  types = await import("@/lib/auth/types");
  pool = await import("@/lib/db/pool");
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
async function publishedCase(title: string, o: { id?: string; url?: string; ages?: (number | null)[]; basis?: string } = {}): Promise<string> {
  // A path the fictional site does not have: the article cannot be read again.
  const url = o.url ?? `https://stiri.fictiv.test/definitie-${++n}`;
  const ages = o.ages ?? [34];
  await db.admin.query("begin");
  const { rows: a } = await db.admin.query("insert into femicid.articles (url, title, publication_name, published_on) values ($1, $2, 'Publicație fictivă', '2026-12-04') returning id", [url, title]);
  const { rows } = await db.admin.query(
    `insert into femicid.cases (id, workflow_status, classification_status, primary_article_id, county_code, victim_count, published_at)
     values (coalesce($3::uuid, gen_random_uuid()), 'published', 'meets_criteria', $1, 'SV', $2, now()) returning id`,
    [a[0].id, ages.length, o.id ?? null],
  );
  await db.admin.query("insert into femicid.case_articles (case_id, article_id) values ($1, $2)", [rows[0].id, a[0].id]);
  for (const [i, age] of ages.entries()) await db.admin.query("insert into femicid.victims (case_id, position, age) values ($1, $2, $3)", [rows[0].id, i + 1, age]);
  if (o.basis) {
    await db.admin.query(
      `insert into femicid.candidate_articles (origin, url, title, status, case_id, published_on, extraction, extraction_method)
       values ('feed', $1, $2, 'approved', $3, '2026-12-04', $4, 'anthropic')`,
      [url, title, rows[0].id, JSON.stringify({ femicide_basis: o.basis })],
    );
  }
  await db.admin.query("commit");
  return rows[0].id;
}

const caseRow = async (id: string) =>
  (
    await db.admin.query(
      `select c.workflow_status as status, c.classification_status as classification, c.victim_count as victims,
              (select array_agg(v.age order by v.position) from femicid.victims v where v.case_id = c.id) as ages
         from femicid.cases c where c.id = $1`,
      [id],
    )
  ).rows[0];
const audit = async (id: string, action: string) =>
  (await db.admin.query("select actor_label, details from femicid.audit_logs where case_id = $1 and action = $2 order by id", [id, action])).rows;
const run = async () => {
  const result = await pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId, discover: false });
  const log = JSON.stringify((await db.admin.query("select log from femicid.ingestion_runs where id = $1", [result.runId])).rows[0].log);
  return { ...result, log };
};
const readable = "https://stiri.fictiv.test/stiri/tentativa-oras-fictiv";

describe("published cases against the definition", () => {
  let partner: string, family: string, neighbour: string, noBasis: string, unclearRead: string, unclearUnread: string, decided: string, current: string, listed: string;

  it("changes nothing when the AI does not answer, and tries again", async () => {
    partner = await publishedCase("Femeie fictivă ucisă de soț");
    family = await publishedCase("Omor fictiv în familie", { ages: [52, 60, null] });
    neighbour = await publishedCase("Femeie fictivă ucisă de un vecin");
    noBasis = await publishedCase("Caz fictiv fără criteriu");
    unclearRead = await publishedCase("Caz fictiv neclar, cu articol citit", { url: readable });
    unclearUnread = await publishedCase("Caz fictiv neclar, fără articol");
    decided = await publishedCase("Omor fictiv în familie, corectat de administrator", { ages: [52, 60] });
    await db.admin.query(
      `insert into femicid.audit_logs (actor_id, actor_label, action, entity_type, entity_id, case_id, details)
       values ($1, 'Admin de test', 'case.updated', 'case', $2::text, $2::uuid, '{"changes": {"victimCount": {"from": 3, "to": 2}}}')`,
      [admin.userId, decided],
    );
    current = await publishedCase("Femeie fictivă ucisă de un vecin, analizată după definiție", { basis: "gender_motive" });
    listed = await publishedCase("Femeie fictivă ucisă de un vecin, pe lista organizației");
    expect(await cases.publishListedCase(admin, listed, "https://stiri.fictiv.test/lista")).toBe(false); // already on the site: only marked

    broken = true;
    const failed = await run();
    broken = false;
    expect(failed.log).toContain("0 cazuri verificate");
    for (const id of [partner, family, neighbour, noBasis, unclearRead, unclearUnread, decided, current]) expect((await caseRow(id)).status).toBe("published");
  }, 60_000);

  it("takes off the site what does not meet it and corrects the victims, once", async () => {
    prompts.length = 0;
    const result = await run();
    expect(result.log).toContain("7 cazuri verificate, 3 retrase de pe site, 1 cu numărul de victime corectat, 1 neclare (păstrate), 0 rămase");
    expect(prompts).toHaveLength(7);

    expect(await caseRow(partner)).toEqual({ status: "published", classification: "meets_criteria", victims: 1, ages: [34] });
    expect(await caseRow(family)).toEqual({ status: "published", classification: "meets_criteria", victims: 1, ages: [52] });
    expect(await caseRow(neighbour)).toMatchObject({ status: "unpublished", classification: "excluded" });
    expect(await caseRow(noBasis)).toMatchObject({ status: "unpublished", classification: "excluded" });
    // Its article was read and still does not show it; with no article to read, the case stays.
    expect(await caseRow(unclearRead)).toMatchObject({ status: "unpublished", classification: "insufficient_information" });
    expect(await caseRow(unclearUnread)).toMatchObject({ status: "published", classification: "meets_criteria" });
    // An administrator set these victims.
    expect(await caseRow(decided)).toMatchObject({ status: "published", victims: 2, ages: [52, 60] });
    expect(await caseRow(current)).toMatchObject({ status: "published" });
    expect(await audit(current, "case.definition_checked")).toHaveLength(0);
    // On the list of Stop Femicidelor: it stays, whatever the definition says.
    expect(await caseRow(listed)).toMatchObject({ status: "published" });
    expect(await audit(listed, "case.definition_checked")).toHaveLength(0);

    expect(await audit(neighbour, "case.unpublished")).toEqual([
      { actor_label: "Analiza AI (automat)", details: { from: "published", to: "unpublished", reason: "Nu corespunde definiției femicidului: Explicație simulată." } },
    ]);
    const { rows: visible } = await db.admin.query("select id from femicid.public_cases where id = any($1::uuid[])", [[neighbour, noBasis, unclearRead]]);
    expect(visible).toHaveLength(0);

    // Checked once; a case published later was decided under the definition.
    prompts.length = 0;
    await publishedCase("Caz fictiv publicat mai târziu, ucisă de un vecin");
    const again = await run();
    expect(prompts).toHaveLength(0);
    expect(again.log).not.toContain("Verificare după definiția");
  }, 60_000);

  it("puts a case back when a later report shows a femicide, unless an administrator withdrew it", async () => {
    expect(await cases.restoreIfWithdrawnByAi(types.AI_ACTOR, neighbour)).toBe(true);
    expect(await caseRow(neighbour)).toMatchObject({ status: "published", classification: "meets_criteria" });
    expect(await cases.restoreIfWithdrawnByAi(types.AI_ACTOR, neighbour)).toBe(false);

    const { rows } = await db.admin.query("select version from femicid.cases where id = $1", [neighbour]);
    await cases.transitionCase(admin, neighbour, rows[0].version, "unpublish", "Retras de administrator (test).");
    expect(await cases.restoreIfWithdrawnByAi(types.AI_ACTOR, neighbour)).toBe(false);
    expect(await caseRow(neighbour)).toMatchObject({ status: "unpublished" });
  });

  it("puts a withdrawn case back at once when an administrator says it is on the list of Stop Femicidelor", async () => {
    const { rows } = await db.admin.query("select a.url from femicid.cases c join femicid.articles a on a.id = c.primary_article_id where c.id = any($1::uuid[]) order by a.url", [[neighbour, unclearRead]]);
    expect(await caseRow(unclearRead)).toMatchObject({ status: "unpublished", classification: "insufficient_information" });
    const text = rows.map((r) => r.url).join("\n");
    expect(await review.importListed(admin, text)).toEqual({ published: 0, restored: 2, queued: 0, refused: [], invalid: [] });
    for (const id of [neighbour, unclearRead]) {
      expect(await caseRow(id)).toMatchObject({ status: "published", classification: "meets_criteria" });
      expect(await audit(id, "case.listed")).toHaveLength(1);
    }
    expect((await audit(neighbour, "case.republished")).at(-1)).toMatchObject({ actor_label: expect.stringContaining("Test admin"), details: { reason: "Cazul este pe lista Stop Femicidelor." } });
    expect(await review.importListed(admin, text)).toMatchObject({ published: 2, restored: 0, queued: 0 });
    expect(await audit(neighbour, "case.listed")).toHaveLength(1);
  });

  it("withdraws the cases the owner asked for, once, and a later report does not bring them back", async () => {
    const { caseId, reason } = corrections.CORRECTIONS.find((c) => !c.county)!;
    const other = await publishedCase("Caz fictiv care rămâne pe site");
    await publishedCase("Caz fictiv retras la cerere", { id: caseId });

    const first = await run();
    expect(first.log).toContain("Retrase de pe site la cererea administratorului: 1 caz.");
    expect(await caseRow(caseId)).toMatchObject({ status: "unpublished", classification: "meets_criteria" });
    expect(await caseRow(other)).toMatchObject({ status: "published" });
    expect(await audit(caseId, "case.unpublished")).toEqual([{ actor_label: "Site-ul (la cererea administratorului)", details: { from: "published", to: "unpublished", reason } }]);
    // It is the administrator's decision, not the AI's.
    expect(await cases.restoreIfWithdrawnByAi(types.AI_ACTOR, caseId)).toBe(false);
    const { caseReviewCsv } = await import("@/lib/admin/case-export");
    expect((await caseReviewCsv()).split("\r\n").find((l) => l.includes(`,${caseId},`))).toContain("Administrator a retras cazul de pe site");

    // Put back by an administrator, it stays.
    const { rows } = await db.admin.query("select version from femicid.cases where id = $1", [caseId]);
    await cases.transitionCase(admin, caseId, rows[0].version, "republish", null);
    expect((await run()).log).not.toContain("la cererea administratorului");
    expect(await caseRow(caseId)).toMatchObject({ status: "published" });
  }, 60_000);

  it("gives a case the county its articles do not name, once", async () => {
    const { caseId, county, reason } = corrections.CORRECTIONS.find((c) => c.county)!;
    const countyOf = async () => (await db.admin.query("select county_code from femicid.cases where id = $1", [caseId])).rows[0].county_code;
    await publishedCase("Caz fictiv fără județ", { id: caseId });
    await db.admin.query("update femicid.cases set county_code = null where id = $1", [caseId]);

    expect((await run()).log).toContain("Județ completat la cererea administratorului: 1 caz.");
    expect(await countyOf()).toBe(county);
    expect(await audit(caseId, "case.updated")).toMatchObject([
      { actor_label: "Site-ul (la cererea administratorului)", details: { changes: { countyCode: { from: null, to: county } }, reason } },
    ]);

    // An administrator who decides otherwise is not overruled.
    await db.admin.query("update femicid.cases set county_code = null where id = $1", [caseId]);
    expect((await run()).log).not.toContain("la cererea administratorului");
    expect(await countyOf()).toBeNull();
  }, 60_000);

  it("lists every case, its articles and every rejected article, with the reason, in one file", async () => {
    await cases.mergeCase(admin, decided, (await db.admin.query("select version from femicid.cases where id = $1", [decided])).rows[0].version, family);
    await db.admin.query(
      `insert into femicid.candidate_articles (origin, url, title, publication_name, status, published_on, extraction, extraction_method, rejection_reason, reviewed_at)
       values ('feed', 'https://stiri.fictiv.test/respins', '=Articol fictiv respins - Ziarul Fictiv', 'Ziarul Fictiv', 'rejected', '2026-12-05', '{"county": "SV"}', 'anthropic', 'Respins automat de analiza AI: motiv fictiv.', now())`,
    );
    const { caseReviewCsv } = await import("@/lib/admin/case-export");
    const csv = await caseReviewCsv();
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("tip,statut,titlu,judet,localitate,data_incidentului,data_articolului,adresa,nr_articole,motiv,id,unit_cu,tip_relatare,istoric");
    const line = (id: string) => lines.find((l) => l.includes(`,${id},`))!;
    expect(line(partner)).toMatch(/^caz,Publicat,Femeie fictivă ucisă de soț,Suceava,,,2026-12-04,https:\/\/stiri\.fictiv\.test\/definitie-\d+,1,,/);
    expect(line(noBasis)).toContain("caz,Retras,Caz fictiv fără criteriu,");
    expect(line(noBasis)).toContain("Nu corespunde definiției femicidului: Explicație simulată.");
    // A merged case keeps its headline and names the case that has its articles now.
    expect(line(decided)).toMatch(new RegExp(`^caz,Unit cu alt caz,"Omor fictiv în familie, corectat de administrator",Suceava,.*,${decided},${family},,.*Administrator a unit cazul cu alt caz$`));
    // Its article is listed with the case that has it now, and says which case brought it.
    const articles = lines.filter((l) => l.startsWith("articol la caz,") && l.includes(`,${family},`));
    expect(articles).toHaveLength(2);
    expect(articles.filter((l) => l.includes(`a venit cu cazul ${decided}`))).toHaveLength(1);
    expect(articles.filter((l) => l.includes("adăugat direct"))).toHaveLength(1);
    expect(csv).not.toContain("@");
    expect(lines.at(-1)).toContain("articol respins,Respins,'=Articol fictiv respins,Suceava,");
    expect(lines.at(-1)).toContain("motiv fictiv.");

    // The rejected articles are the ones left out when the file would be too large.
    const short = (await caseReviewCsv(100)).trim().split("\r\n");
    expect(short).toEqual(lines.slice(0, -1));
  });

  it("lets an administrator put a withdrawn case back for good", async () => {
    const { rows } = await db.admin.query("select version from femicid.cases where id = $1", [noBasis]);
    await db.admin.query("update femicid.cases set classification_status = 'meets_criteria' where id = $1", [noBasis]);
    await cases.transitionCase(admin, noBasis, rows[0].version, "republish", null);
    prompts.length = 0;
    await run();
    expect(prompts).toHaveLength(0);
    expect(await caseRow(noBasis)).toMatchObject({ status: "published" });
  }, 60_000);
});
