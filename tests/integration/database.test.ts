import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CaseFields } from "@/lib/admin/validation";
import type { AdminUser } from "@/lib/auth/types";
import type { Dataset } from "@/types/case";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

let db: TestDatabase;
let admin: AdminUser;

// Modules that read DATABASE_URL are imported after the test database exists.
let cases: typeof import("@/lib/admin/cases");
let repository: typeof import("@/lib/data/db-repository");
let pool: typeof import("@/lib/db/pool");

beforeAll(async () => {
  db = await createTestDatabase();
  process.env.DATABASE_URL = db.appUrl;
  cases = await import("@/lib/admin/cases");
  repository = await import("@/lib/data/db-repository");
  pool = await import("@/lib/db/pool");
  admin = await createAdministrator(db, "admin");
});

afterAll(async () => {
  await pool?.getPool().end();
  await db?.drop();
});

const FIELDS: CaseFields = {
  displayTitle: null,
  incidentDate: "2026-11-02",
  incidentDatePrecision: "day",
  countyCode: "CJ",
  locality: null,
  areaType: null,
  victimCount: 1,
  victimAges: [null],
  perpetratorRelationship: null,
  previousViolenceReported: null,
  protectionOrderIssued: null,
  previousThreatsDocumented: null,
  classificationStatus: "needs_verification",
  internalNotes: "Notă internă de test",
};

const article = (n: number) => ({
  url: `https://exemplu-fictiv.ro/stiri/${n}`,
  title: `Caz fictiv: articol de test ${n}`,
  publicationName: "Publicație Fictivă",
  publishedOn: "2026-11-03",
});

async function app<T extends object>(sql: string, params: unknown[] = []) {
  return pool.getPool().query<T & import("pg").QueryResultRow>(sql, params);
}

describe("least-privilege application role", () => {
  it("cannot read Supabase Auth data or change the schema", async () => {
    await expect(app("select * from auth.users")).rejects.toThrow(/permission denied/);
    await expect(app("create table femicid.x (id int)")).rejects.toThrow(/permission denied/);
    await expect(app("drop table femicid.cases")).rejects.toThrow(/must be owner|permission denied/);
  });

  it("can only append to the audit log, and nobody can rewrite it", async () => {
    await app("insert into femicid.audit_logs (actor_label, action, entity_type) values ('test', 'test.entry', 'settings')");
    await expect(app("update femicid.audit_logs set action = 'x'")).rejects.toThrow(/permission denied/);
    await expect(app("delete from femicid.audit_logs")).rejects.toThrow(/permission denied/);
    // Even the schema owner is stopped by the append-only trigger.
    await expect(db.admin.query("update femicid.audit_logs set action = 'x'")).rejects.toThrow(/append-only/);
    await expect(db.admin.query("truncate femicid.audit_logs")).rejects.toThrow(/append-only/);
  });

  it("stores only http(s) or demo article URLs", async () => {
    await expect(
      app("insert into femicid.articles (url, title, publication_name, published_on) values ('javascript:alert(1)', 't', 'p', '2026-01-01')"),
    ).rejects.toThrow(/check constraint/);
  });

  it("rate limits within a window", async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const { rows } = await app<{ ok: boolean }>("select femicid.consume_rate_limit('test:key', 3, 60) as ok");
      results.push(rows[0].ok);
    }
    expect(results).toEqual([true, true, true, false]);
  });
});

describe("demonstration import and public repository", () => {
  const json = JSON.parse(readFileSync(new URL("../../src/data/demo/dataset.json", import.meta.url), "utf8")) as Dataset;

  it("refuses to serve a demo database as real data, and serves it as demo", async () => {
    execFileSync("node", ["scripts/db-import-demo.ts"], { env: { ...process.env, DATABASE_URL: db.appUrl }, stdio: "pipe" });

    process.env.FEMICID_DATA_SOURCE = "database";
    await expect(repository.databaseRepository.getPublishedDataset()).rejects.toThrow(/"demo" dataset/);

    process.env.FEMICID_DATA_SOURCE = "database-demo";
    const dataset = await repository.databaseRepository.getPublishedDataset();
    expect(dataset.meta).toEqual(json.meta);

    // Same cases as the bundled JSON, apart from generated identifiers.
    const normalize = (d: Dataset) =>
      d.cases
        .map((c) => {
          const rest: Partial<typeof c> = { ...c };
          delete rest.id;
          delete rest.articles;
          delete rest.primaryArticleId;
          return {
            ...rest,
            primary: c.articles.find((a) => a.id === c.primaryArticleId)?.url,
            articles: c.articles
              .map((a) => ({ ...a, id: undefined }))
              .sort((x, y) => x.url.localeCompare(y.url)),
          };
        })
        .sort((a, b) => (a.primary ?? "").localeCompare(b.primary ?? ""));
    expect(normalize(dataset)).toEqual(normalize(json));
  });

  it("never exposes moderation fields through the public views", async () => {
    const { rows } = await app<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'femicid' and table_name like 'public_%'",
    );
    const columns = rows.map((r) => r.column_name);
    for (const forbidden of ["internal_notes", "workflow_status", "classification_status", "created_by", "updated_by", "review_requested_by"]) {
      expect(columns).not.toContain(forbidden);
    }
  });
});

describe("case administration (data layer)", () => {
  async function isPublic(caseId: string) {
    const { rowCount } = await app("select 1 from femicid.public_cases where id = $1", [caseId]);
    return rowCount === 1;
  }
  async function version(caseId: string) {
    return (await cases.getCase(caseId))!.version;
  }

  it("runs the full editorial workflow with audit entries", async () => {
    const { caseId } = await cases.createCase(admin, FIELDS, article(1));
    expect(await isPublic(caseId)).toBe(false);

    await expect(cases.createCase(admin, FIELDS, article(1))).rejects.toThrow(/deja înregistrat/);
    await expect(cases.transitionCase(admin, caseId, await version(caseId), "publish", null)).rejects.toThrow(/nu este disponibilă/);

    await cases.transitionCase(admin, caseId, await version(caseId), "submit", null);
    await expect(cases.transitionCase(admin, caseId, await version(caseId), "publish", null)).rejects.toThrow(/criteriile/);

    const v = await version(caseId);
    await cases.updateCase(admin, caseId, v, { ...FIELDS, classificationStatus: "meets_criteria" });
    // A second edit based on the same (now stale) version is refused.
    await expect(cases.updateCase(admin, caseId, v, { ...FIELDS, locality: "Altă localitate" })).rejects.toThrow(/modificat între timp/);

    const published = await cases.transitionCase(admin, caseId, await version(caseId), "publish", null);
    expect(published.publicChanged).toBe(true);
    expect(await isPublic(caseId)).toBe(true);

    await expect(
      cases.updateCase(admin, caseId, await version(caseId), { ...FIELDS, classificationStatus: "excluded" }),
    ).rejects.toThrow(/Retrageți-l mai întâi/);

    await expect(cases.transitionCase(admin, caseId, await version(caseId), "unpublish", null)).rejects.toThrow(/motivul/);
    await cases.transitionCase(admin, caseId, await version(caseId), "unpublish", "Test");
    expect(await isPublic(caseId)).toBe(false);
    await expect(cases.deleteDraft(admin, caseId, await version(caseId))).rejects.toThrow(/Doar ciornele/);

    const { rows } = await app<{ action: string }>("select action from femicid.audit_logs where case_id = $1 order by id", [caseId]);
    expect(rows.map((r) => r.action)).toEqual([
      "case.created",
      "case.submitted_for_review",
      "case.updated",
      "case.published",
      "case.unpublished",
    ]);
    // Internal notes are never copied into the append-only log.
    const { rows: leaked } = await app("select 1 from femicid.audit_logs where details::text like '%Notă internă%'");
    expect(leaked).toEqual([]);
  });

  it("manages sources: primary article rules and orphan cleanup", async () => {
    const { caseId } = await cases.createCase(admin, FIELDS, article(10));
    await cases.addArticle(admin, caseId, article(11), false);
    let c = (await cases.getCase(caseId))!;
    const primary = c.articles.find((a) => a.isPrimary)!;
    const other = c.articles.find((a) => !a.isPrimary)!;
    expect(primary.url).toBe(article(10).url);

    await expect(cases.removeArticle(admin, caseId, primary.id)).rejects.toThrow(/sursa principală/);
    await cases.setPrimaryArticle(admin, caseId, other.id);
    await cases.removeArticle(admin, caseId, primary.id);
    c = (await cases.getCase(caseId))!;
    expect(c.articles.map((a) => a.url)).toEqual([article(11).url]);
    const { rowCount } = await app("select 1 from femicid.articles where id = $1", [primary.id]);
    expect(rowCount).toBe(0);
  });

  it("names a case after its main source, without the publication's own name", async () => {
    const named = (n: number) => ({ ...article(n), title: `Caz fictiv ${n} - Publicație Fictivă` });
    const { caseId } = await cases.createCase(admin, FIELDS, named(15));
    await cases.addArticle(admin, caseId, { ...named(16), publishedOn: "2026-11-02" }, false);
    const listed = async () => (await cases.listCases({ status: "active", county: null, q: caseId, page: 1 })).items.map((c) => c.title);
    // The main source, although the other article is older.
    expect(await listed()).toEqual(["Caz fictiv 15"]);
    const c = (await cases.getCase(caseId))!;
    expect(c.title).toBe("Caz fictiv 15");
    // Stored as the newspaper wrote it.
    expect(c.articles.map((a) => a.title)).toEqual([named(16).title, named(15).title]);
    await cases.setPrimaryArticle(admin, caseId, c.articles[0].id);
    expect(await listed()).toEqual(["Caz fictiv 16"]);
  });

  it("merges a duplicate: sources move, the duplicate stops counting", async () => {
    const a = await cases.createCase(admin, FIELDS, article(20));
    const b = await cases.createCase(admin, FIELDS, article(21));
    await cases.mergeCase(admin, b.caseId, await version(b.caseId), a.caseId);
    const target = (await cases.getCase(a.caseId))!;
    const source = (await cases.getCase(b.caseId))!;
    expect(target.articles.map((x) => x.url).sort()).toEqual([article(20).url, article(21).url]);
    expect(source.workflowStatus).toBe("merged");
    expect(source.mergedIntoId).toBe(a.caseId);
    expect(target.mergedFrom.map((m) => m.id)).toEqual([b.caseId]);
    await expect(cases.mergeCase(admin, a.caseId, await version(a.caseId), a.caseId)).rejects.toThrow(/alt caz/);
  });

  it("deletes a never-published draft together with its sources", async () => {
    const { caseId } = await cases.createCase(admin, FIELDS, article(30));
    await cases.deleteDraft(admin, caseId, await version(caseId));
    expect(await cases.getCase(caseId)).toBeNull();
    const { rowCount } = await app("select 1 from femicid.articles where url = $1", [article(30).url]);
    expect(rowCount).toBe(0);
    const { rows } = await app<{ action: string }>("select action from femicid.audit_logs where case_id = $1 order by id desc limit 1", [caseId]);
    expect(rows[0].action).toBe("case.deleted");
  });
});
