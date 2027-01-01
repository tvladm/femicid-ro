import { describe, expect, it } from "vitest";
import dataset from "@/data/demo/dataset.json";
import { toPublicCase, type PublicCase } from "@/lib/data/public-case";
import { COUNTY_CODES } from "@/lib/geography/counties";
import {
  casesInCounty,
  casesOfCountry,
  countByCounty,
  coverageGapsFor,
  defaultPeriods,
  filterByPeriod,
  sortByRecency,
  summarize,
  yearsWithData,
} from "@/lib/statistics/aggregate";
import { buildPeriodOptions, defaultPeriod, parsePeriodKey, type Period } from "@/lib/statistics/periods";
import type { Dataset } from "@/types/case";

const data = dataset as Dataset;
const cases = data.cases.map(toPublicCase);
const periods: Period[] = [...yearsWithData(cases).map((year) => ({ kind: "year" as const, year })), { kind: "all" }];

describe("aggregation", () => {
  it.each(periods)("county counts + unassigned equal the total (%o)", (period) => {
    const s = summarize(cases, period, "ro");
    const sum = Object.values(s.byCounty).reduce((a, b) => a + b, 0);
    expect(sum).toBe(s.assignedToCounty);
    expect(s.assignedToCounty + s.unassigned).toBe(s.total);
    expect(Object.keys(s.byCounty)).toHaveLength(42);
  });

  it("sums yearly totals to the all-period total", () => {
    const yearly = yearsWithData(cases).reduce((acc, year) => acc + summarize(cases, { kind: "year", year }, "ro").total, 0);
    expect(yearly).toBe(summarize(cases, { kind: "all" }, "ro").total);
    expect(summarize(cases, { kind: "all" }, "ro").total).toBe(data.cases.length);
  });

  it("counts an incident once regardless of how many articles document it", () => {
    const multi = data.cases.find((c) => c.articles.length >= 3)!;
    expect(multi).toBeDefined();
    const counts = countByCounty([toPublicCase(multi)], "ro");
    expect(counts[multi.countyCode!]).toBe(1);
  });

  it("shows one publication per case: the primary article only", () => {
    const multi = data.cases.find((c) => c.articles.length >= 3)!;
    const pub = toPublicCase(multi);
    const primary = multi.articles.find((a) => a.id === multi.primaryArticleId)!;
    expect(pub.primarySource.url).toBe(primary.url);
    expect(JSON.stringify(pub)).not.toContain(multi.articles.find((a) => a.id !== primary.id)!.url);
  });

  it("sorts newest first by incident date, falling back to publication date", () => {
    const sorted = sortByRecency(cases);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1].referenceDate.padEnd(10, "-00");
      const cur = sorted[i].referenceDate.padEnd(10, "-00");
      expect(prev >= cur).toBe(true);
    }
  });

  it("never substitutes publication dates for unknown incident dates silently", () => {
    const unknown = cases.filter((c) => c.incidentDate === null);
    expect(unknown.length).toBeGreaterThan(0);
    for (const c of unknown) {
      expect(c.referenceIsIncidentDate).toBe(false);
      expect(c.referenceDate).toBe(c.primarySource.publishedOn);
    }
  });

  it("returns county cases for a period", () => {
    const b2026 = casesInCounty(cases, "B", { kind: "year", year: 2026 });
    expect(b2026.length).toBe(summarize(cases, { kind: "year", year: 2026 }, "ro").byCounty.B);
    expect(b2026.every((c) => c.countyCode === "B" && c.year === 2026)).toBe(true);
  });

  it("applies coverage gaps only to single years", () => {
    expect(coverageGapsFor(data.meta.coverageGaps, { kind: "year", year: 2024 }, "ro").has("MH")).toBe(true);
    expect(coverageGapsFor(data.meta.coverageGaps, { kind: "all" }, "ro").size).toBe(0);
    expect(coverageGapsFor(data.meta.coverageGaps, { kind: "year", year: 2024 }, "md").size).toBe(0);
    // No cases are recorded where there was no coverage.
    for (const gap of data.meta.coverageGaps) {
      const inYear = filterByPeriod(cases, { kind: "year", year: gap.year });
      expect(inYear.some((c) => c.countyCode && gap.countyCodes.includes(c.countyCode))).toBe(false);
    }
  });
});

describe("countries", () => {
  // A fictional case moved to a district, because the demo data has none there.
  const chisinau: PublicCase = { ...cases.find((c) => c.year === 2025)!, id: "test-md", country: "md", countyCode: "MD-CU" };

  it("keep their own cases, years and counts", () => {
    const both = [...cases, chisinau];
    expect(casesOfCountry(both, "ro")).toEqual({ cases, years: [2024, 2025, 2026], range: { first: 2024, last: 2026 } });
    const md = casesOfCountry(both, "md");
    expect(md).toEqual({ cases: [chisinau], years: [2025], range: { first: 2025, last: 2025 } });
    const { total, byCounty } = summarize(md.cases, { kind: "all" }, "md");
    expect(total).toBe(1);
    expect(byCounty["MD-CU"]).toBe(1);
    expect(Object.keys(byCounty)).toHaveLength(37);
  });

  it("without cases offer the years of the archive and have no range", () => {
    expect(casesOfCountry(cases, "md")).toEqual({ cases: [], years: [2024, 2025, 2026], range: null });
  });

  it("open on a year of their own, or on that of the archive before their first case", () => {
    expect(defaultPeriods([...cases, chisinau], 2027)).toEqual({ ro: { kind: "year", year: 2026 }, md: { kind: "year", year: 2025 } });
    expect(defaultPeriods(cases, 2027)).toEqual({ ro: { kind: "year", year: 2026 }, md: { kind: "year", year: 2026 } });
  });
});

describe("period options", () => {
  it("always includes the current year, newest first, then all years", () => {
    const opts = buildPeriodOptions([2024, 2025], 2027);
    expect(opts.map((o) => o.label)).toEqual(["2027", "2025", "2024", "Toți anii"]);
    expect(parsePeriodKey("2025")).toEqual({ kind: "year", year: 2025 });
    expect(parsePeriodKey("all")).toEqual({ kind: "all" });
    expect(parsePeriodKey("x")).toBeNull();
  });

  it("opens on the newest year that has a few cases", () => {
    const opensOn = (counts: Record<number, number>, currentYear: number) =>
      defaultPeriod(
        Object.entries(counts).flatMap(([year, n]) => Array.from({ length: n }, () => ({ year: Number(year) }))),
        currentYear,
      );
    expect(opensOn({ 2025: 48, 2026: 46 }, 2026)).toEqual({ kind: "year", year: 2026 });
    // January: the new year waits until it has five cases.
    expect(opensOn({ 2026: 46 }, 2027)).toEqual({ kind: "year", year: 2026 });
    expect(opensOn({ 2026: 46, 2027: 4 }, 2027)).toEqual({ kind: "year", year: 2026 });
    expect(opensOn({ 2026: 46, 2027: 5 }, 2027)).toEqual({ kind: "year", year: 2027 });
    // An archive that has just begun, and an empty one.
    expect(opensOn({ 2026: 2, 2027: 1 }, 2027)).toEqual({ kind: "year", year: 2027 });
    expect(opensOn({}, 2027)).toEqual({ kind: "year", year: 2027 });
  });
});

describe("demonstration dataset (ethical constraints)", () => {
  const FICTIONAL = /fictiv|demonstrativ|exemplu|test|probă|demonstrație|demo/i;

  it("is explicitly marked as demo data", () => {
    expect(data.meta.kind).toBe("demo");
  });

  it("covers the scenarios the interface must handle", () => {
    const all = summarize(cases, { kind: "all" }, "ro");
    const y2026 = summarize(cases, { kind: "year", year: 2026 }, "ro");
    expect(yearsWithData(cases).length).toBeGreaterThanOrEqual(3);
    expect(Object.values(y2026.byCounty).filter((n) => n === 0).length).toBeGreaterThan(0);
    expect(Object.values(y2026.byCounty).some((n) => n === 1)).toBe(true);
    expect(Math.max(...Object.values(y2026.byCounty))).toBeGreaterThanOrEqual(11);
    expect(all.unassigned).toBeGreaterThan(0);
    expect(data.cases.some((c) => c.incidentDate?.precision === "month")).toBe(true);
    expect(data.cases.some((c) => (c.victimCount ?? 0) > 1)).toBe(true);
    expect(data.cases.some((c) => c.victims.some((v) => v.age === null))).toBe(true);
    expect(new Set(COUNTY_CODES.filter((code) => all.byCounty[code]! > 0)).size).toBeGreaterThan(30);
  });

  it("uses only fictional headlines, publications and local URLs", () => {
    for (const c of data.cases) {
      for (const a of c.articles) {
        expect(a.title).toMatch(FICTIONAL);
        expect(a.publicationName).toMatch(FICTIONAL);
        expect(a.url.startsWith("/demonstrativ/articol/")).toBe(true);
      }
      expect(c.locality).toBeNull();
    }
  });

  it("is deterministic (stable totals)", () => {
    expect(data.cases).toHaveLength(135);
    expect(summarize(cases, { kind: "year", year: 2026 }, "ro").total).toBe(46);
  });
});
