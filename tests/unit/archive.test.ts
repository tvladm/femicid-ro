import { describe, expect, it } from "vitest";
import dataset from "@/data/demo/dataset.json";
import { activeFilterTags } from "@/lib/archive/describe";
import {
  DEFAULT_FILTERS,
  activeFilterCount,
  applyArchiveFilters,
  archiveHref,
  countUnknownDateExclusions,
  indexCases,
  isValidDay,
  matchesQuery,
  normalizeSearchText,
  pageWindow,
  paginate,
  parseArchiveParams,
  searchIndexOf,
  serializeArchiveFilters,
  type ArchiveFilters,
} from "@/lib/archive/filters";
import { ageGroupOf, isIntimatePartner } from "@/lib/classification/categories";
import { toPublicCase, type PublicCase } from "@/lib/data/public-case";
import { summarize } from "@/lib/statistics/aggregate";
import type { Dataset } from "@/types/case";

const data = dataset as Dataset;
const cases = data.cases.map(toPublicCase);
const indexed = indexCases(cases);
const params = (qs: string) => parseArchiveParams(new URLSearchParams(qs));
const run = (qs: string) => applyArchiveFilters(indexed, params(qs));

describe("URL parameters", () => {
  it("parses the documented examples", () => {
    expect(params("judet=cluj")).toMatchObject({ county: "CJ", year: null });
    expect(params("an=2026")).toMatchObject({ year: 2026, county: null });
    expect(params("judet=iasi&an=2025")).toMatchObject({ county: "IS", year: 2025 });
    expect(params("an=2026&luna=10")).toMatchObject({ year: 2026, month: 10 });
  });

  it("ignores invalid values instead of failing", () => {
    const f = params("judet=atlantida&an=20x6&luna=13&de_la=2026-02-30&varsta=99&relatie=x&mediu=x&pagina=-2&ordine=x");
    expect(f).toEqual(DEFAULT_FILTERS);
  });

  it("swaps an inverted date range", () => {
    expect(params("de_la=2026-05-01&pana_la=2026-01-01")).toMatchObject({ from: "2026-01-01", to: "2026-05-01" });
  });

  it("round-trips through serialization with defaults omitted", () => {
    const f: ArchiveFilters = {
      country: "ro",
      county: "BN",
      q: "Iași",
      year: 2025,
      month: 3,
      from: "2025-01-01",
      to: "2025-06-30",
      age: "under18",
      relationship: "former_partner",
      area: "rural",
      sort: "oldest",
      page: 2,
    };
    const qs = serializeArchiveFilters(f);
    expect(qs).toContain("judet=bistrita-nasaud");
    expect(qs).toContain("varsta=sub-18");
    expect(qs).toContain("relatie=fost-partener");
    expect(params(qs)).toEqual(f);
    expect(serializeArchiveFilters(DEFAULT_FILTERS)).toBe("");
    expect(archiveHref({ county: "CJ", year: 2026 })).toBe("/cazuri?judet=cluj&an=2026");
    expect(archiveHref({ country: "md" })).toBe("/cazuri?tara=moldova");
    expect(archiveHref({ county: "MD-CU", year: 2026 })).toBe("/cazuri?raion=chisinau&an=2026");
  });

  it("validates calendar days", () => {
    expect(isValidDay("2024-02-29")).toBe(true);
    expect(isValidDay("2025-02-29")).toBe(false);
    expect(isValidDay("2025-13-01")).toBe(false);
    expect(isValidDay("2025-1-01")).toBe(false);
  });
});

describe("search", () => {
  it("normalizes case and Romanian diacritics (comma and cedilla forms)", () => {
    expect(normalizeSearchText("IAȘI")).toBe("iasi");
    expect(normalizeSearchText("Iaşi")).toBe("iasi");
    expect(normalizeSearchText("  Timiș — Ţara  ")).toBe("timis tara");
  });

  it("finds Iași when searching for Iasi", () => {
    const withoutDiacritics = run("q=iasi");
    expect(withoutDiacritics.length).toBeGreaterThan(0);
    expect(withoutDiacritics).toEqual(run("q=Iași"));
    expect(withoutDiacritics.every((c) => searchIndexOf(c).includes(" iasi"))).toBe(true);
  });

  it("matches every word as a word prefix, in any field", () => {
    const index = " caz fictiv judetul cluj gazeta exemplu ";
    expect(matchesQuery(index, "cluj gazeta")).toBe(true);
    expect(matchesQuery(index, "gaz clu")).toBe(true);
    expect(matchesQuery(index, "luj")).toBe(false);
    expect(matchesQuery(index, "cluj timis")).toBe(false);
  });

  it("searches publication names", () => {
    const hits = run("q=foaia locala de proba");
    expect(hits.length).toBeGreaterThan(0);
    expect(
      hits.every((c) => c.primarySource.publicationName === "Foaia Locală de Probă"),
    ).toBe(true);
  });

  it("does not index victim ages", () => {
    const minor = cases.find((c) => c.victimAgeGroups.includes("under18"))!;
    expect(searchIndexOf(minor)).not.toMatch(/\b16\b/);
  });
});

describe("filters", () => {
  it("agrees with the map aggregation for county and year", () => {
    expect(run("judet=cluj&an=2026")).toHaveLength(summarize(cases, { kind: "year", year: 2026 }, "ro").byCounty.CJ!);
    expect(run("an=2026")).toHaveLength(46);
    expect(run("judet=bucuresti&an=2026")).toHaveLength(12);
    expect(run("")).toHaveLength(cases.length);
  });

  it("shows one country at a time", () => {
    // Fictional cases moved to two districts, because the demo data has none there.
    const moved = cases.slice(0, 3).map((c, i): PublicCase => ({
      ...c,
      id: `test-md-${i}`,
      country: "md",
      countyCode: i === 2 ? null : (["MD-CU", "MD-CL"] as const)[i],
    }));
    const both = indexCases([...cases, ...moved]);
    const ids = (qs: string) => applyArchiveFilters(both, params(qs)).map((c) => c.id).sort();
    expect(ids("")).toHaveLength(cases.length);
    expect(ids("tara=moldova")).toEqual(["test-md-0", "test-md-1", "test-md-2"]);
    expect(ids("raion=chisinau")).toEqual(["test-md-0"]);
    expect(ids("tara=moldova&q=calarasi")).toEqual(["test-md-1"]);
    // Both countries have a Călărași.
    expect(ids("raion=calarasi")).toEqual(["test-md-1"]);
    expect(ids("judet=calarasi").some((id) => id.startsWith("test-md"))).toBe(false);
  });

  it("filters by reference month", () => {
    const result = run("an=2026&luna=10");
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((c) => c.referenceDate.startsWith("2026-10"))).toBe(true);
  });

  it("uses only incident dates for the date range", () => {
    const f = params("de_la=2025-03-01&pana_la=2025-05-31");
    const result = applyArchiveFilters(indexed, f);
    expect(result.every((c) => c.incidentDate !== null)).toBe(true);
    expect(result.every((c) => c.incidentDate!.value.slice(0, 7) >= "2025-03" && c.incidentDate!.value <= "2025-05-31")).toBe(
      true,
    );
    const excluded = countUnknownDateExclusions(indexed, f);
    const expected = cases.filter(
      (c) => c.incidentDate === null && c.primarySource.publishedOn >= "2025-03-01" && c.primarySource.publishedOn <= "2025-05-31",
    ).length;
    expect(excluded).toBe(expected);
  });

  it("includes month-precision dates that overlap the range", () => {
    const monthOnly = cases.find((c) => c.incidentDate?.precision === "month")!;
    const month = monthOnly.incidentDate!.value;
    const result = run(`de_la=${month}-15&pana_la=${month}-16`);
    expect(result.map((c) => c.id)).toContain(monthOnly.id);
  });

  it("treats unknown values as their own category, never as a negative answer", () => {
    const unknownRel = run("relatie=indisponibil");
    expect(unknownRel.length).toBeGreaterThan(0);
    expect(unknownRel.every((c) => c.relationship === null)).toBe(true);
    const total = ["sot", "fost-sot", "partener", "fost-partener", "familie", "cunoscut", "persoana-necunoscuta", "indisponibil"]
      .map((slug) => run(`relatie=${slug}`).length)
      .reduce((a, b) => a + b, 0);
    expect(total).toBe(cases.length);

    const areas = ["urban", "rural", "indisponibil"].map((slug) => run(`mediu=${slug}`).length);
    expect(areas.reduce((a, b) => a + b, 0)).toBe(cases.length);
  });

  it("groups minors as 'Sub 18 ani' without exposing exact ages", () => {
    const minors = run("varsta=sub-18");
    expect(minors).toHaveLength(1);
    expect(JSON.stringify(minors[0])).not.toMatch(/"age"/);
    expect(ageGroupOf(16)).toBe("under18");
    expect(ageGroupOf(18)).toBe("18-24");
    expect(ageGroupOf(65)).toBe("65plus");
    expect(ageGroupOf(null)).toBe("unknown");
  });

  it("sorts newest or oldest first", () => {
    const recent = run("an=2025");
    const oldest = run("an=2025&ordine=vechi");
    expect(oldest).toEqual([...recent].reverse());
  });

  it("counts active filters and describes them", () => {
    const f = params("q=cluj&judet=cluj&an=2026&luna=3&de_la=2026-01-01&ordine=vechi&pagina=2");
    expect(activeFilterCount(f)).toBe(5);
    // The search text, the county and the year are visible in their own fields.
    expect(activeFilterTags(f).map((t) => t.label)).toEqual(["Luna: martie", "Începând cu 1 ianuarie 2026"]);
  });

  it("returns null for intimate-partner status when the relationship is unknown", () => {
    expect(isIntimatePartner(null)).toBeNull();
    expect(isIntimatePartner("former_husband")).toBe(true);
    expect(isIntimatePartner("stranger")).toBe(false);
  });
});

describe("pagination", () => {
  it("clamps pages and reports positions", () => {
    const items = Array.from({ length: 45 }, (_, i) => i);
    expect(paginate(items, 1, 20)).toMatchObject({ page: 1, pageCount: 3, start: 1, end: 20 });
    expect(paginate(items, 3, 20)).toMatchObject({ page: 3, start: 41, end: 45 });
    expect(paginate(items, 99, 20).page).toBe(3);
    expect(paginate([], 4, 20)).toMatchObject({ page: 1, pageCount: 1, start: 0, end: 0 });
  });

  it("builds a compact page window", () => {
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(1, 12)).toEqual([1, 2, 3, 4, null, 12]);
    expect(pageWindow(6, 12)).toEqual([1, null, 5, 6, 7, null, 12]);
    expect(pageWindow(12, 12)).toEqual([1, null, 9, 10, 11, 12]);
  });
});
