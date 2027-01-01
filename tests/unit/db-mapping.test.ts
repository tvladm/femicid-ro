import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { matchesQuery, searchIndexOf } from "@/lib/archive/filters";
import { lastUpdatedFrom, rowsToCases, rowsToCoverageGaps, type PublicCaseRow } from "@/lib/data/db-mapping";
import { toPublicCase } from "@/lib/data/public-case";
import { COUNTIES } from "@/lib/geography/counties";

const ROW: PublicCaseRow = {
  id: "c1",
  incident_date: "2026-03",
  incident_date_precision: "month",
  county_code: "CJ",
  locality: null,
  area_type: null,
  victim_count: 2,
  perpetrator_relationship: null,
  previous_violence_reported: null,
  protection_order_issued: false,
  previous_threats_documented: true,
  display_title: null,
  primary_article_id: "a2",
};

describe("database row mapping", () => {
  it("builds cases with ordered victims and articles, keeping unknowns as null", () => {
    const [c] = rowsToCases(
      [ROW],
      [
        { case_id: "c1", position: 2, age: null },
        { case_id: "c1", position: 1, age: 41 },
      ],
      [
        { case_id: "c1", article_id: "a2", url: "https://b.ro/2", title: "B", publication_name: "P2", published_on: "2026-03-05" },
        { case_id: "c1", article_id: "a1", url: "https://a.ro/1", title: "A", publication_name: "P1", published_on: "2026-03-04" },
      ],
    );
    expect(c.incidentDate).toEqual({ value: "2026-03", precision: "month" });
    expect(c.victims).toEqual([{ age: 41 }, { age: null }]);
    expect(c.articles.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(c.previousViolenceReported).toBeNull();
    expect(c.protectionOrderIssued).toBe(false);
    expect(c.primaryArticleId).toBe("a2");
  });

  it("shows headlines without the publication's name, but an editor's title as written", () => {
    const article = { case_id: "c1", article_id: "a2", url: "https://ziarfictiv.ro/2", title: "Caz fictiv - Ziarul Fictiv", publication_name: "Ziarul Fictiv", published_on: "2026-03-05" };
    const shown = (row: PublicCaseRow) => toPublicCase(rowsToCases([row], [], [article])[0]);
    expect(shown(ROW)).toMatchObject({ title: "Caz fictiv", primarySource: { publicationName: "Ziarul Fictiv" } });

    // A headline an editor replaced (it may identify someone) is neither sent to the browser nor searchable.
    const replaced = shown({ ...ROW, display_title: "Titlu ales - Ziarul Fictiv" });
    expect(replaced.title).toBe("Titlu ales - Ziarul Fictiv");
    expect(JSON.stringify(replaced)).not.toContain("Caz fictiv");
    expect(matchesQuery(searchIndexOf(replaced), "titlu ales")).toBe(true);
    expect(matchesQuery(searchIndexOf(replaced), "caz")).toBe(false);
  });

  it("rejects county codes outside the registry", () => {
    expect(() => rowsToCases([{ ...ROW, county_code: "ZZ" }], [], [])).toThrow(/county/);
  });

  it("groups coverage gaps by year", () => {
    expect(
      rowsToCoverageGaps([
        { year: 2025, county_code: "SJ" },
        { year: 2024, county_code: "SJ" },
        { year: 2024, county_code: "MH" },
      ]),
    ).toEqual([
      { year: 2024, countyCodes: ["MH", "SJ"] },
      { year: 2025, countyCodes: ["SJ"] },
    ]);
  });

  it("dates the last public change in Europe/Bucharest", () => {
    // 22:30 UTC on 31 December is already 1 January in Bucharest.
    expect(lastUpdatedFrom(new Date("2026-12-31T22:30:00Z"))).toBe("2027-01-01");
    expect(lastUpdatedFrom(null)).toBeNull();
  });
});

describe("database schema", () => {
  const dir = new URL("../../supabase/migrations/", import.meta.url);
  const sql = readdirSync(dir).sort().map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");

  it("seeds exactly the county registry", () => {
    const rows = [...sql.matchAll(/\('([A-Z]{1,2})', '([^']+)', '([a-z0-9-]+)'\)/g)].map((m) => [m[1], m[2], m[3]]);
    expect(rows).toEqual(COUNTIES.map((c) => [c.code, c.name, c.slug]));
  });

  it("keeps private moderation fields out of the public views", () => {
    const views = sql.slice(sql.indexOf("create view femicid.public_cases"), sql.indexOf("-- Privileges and Row Level Security"));
    for (const column of ["internal_notes", "created_by", "updated_by", "review_requested_by", "workflow_status, ", "classification_status"]) {
      expect(views.includes(`c.${column}`)).toBe(false);
    }
  });

  it("enables Row Level Security on every table", () => {
    const tables = [...sql.matchAll(/create table femicid\.(\w+)/g)].map((m) => m[1]);
    for (const t of tables) expect(sql).toContain(`alter table femicid.${t} enable row level security`);
  });
});
