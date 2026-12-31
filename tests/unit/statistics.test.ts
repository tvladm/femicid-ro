import { describe, expect, it } from "vitest";
import dataset from "@/data/demo/dataset.json";
import { toPublicCase } from "@/lib/data/public-case";
import { summarize, yearRange } from "@/lib/statistics/aggregate";
import {
  ADDITIONAL_INDICATORS,
  ageDistribution,
  compareWithPreviousYear,
  countyRanking,
  countyTiers,
  coveredMonths,
  filterScope,
  isSuppressed,
  largestCategory,
  monthlySeries,
  monthsBetween,
  overview,
  relationshipDistribution,
  share,
  triStateCount,
  yearlySeries,
} from "@/lib/statistics/stats";
import type { Dataset } from "@/types/case";

const data = dataset as Dataset;
const cases = data.cases.map(toPublicCase);
const range = yearRange(cases);
const cutoff = data.meta.lastUpdated!; // 2026-12-15
const all = { period: { kind: "all" as const }, county: null };
const y2026 = { period: { kind: "year" as const, year: 2026 }, county: null };

describe("overview", () => {
  it("separates incidents from victims and agrees with the map", () => {
    const scoped = filterScope(cases, y2026);
    const o = overview(scoped, coveredMonths(y2026.period, data.meta.coverageStart, cutoff).length);
    expect(o.incidents).toBe(46);
    expect(o.incidents).toBe(summarize(cases, y2026.period).total);
    const knownVictims = scoped.filter((c) => c.victimCount !== null).reduce((s, c) => s + c.victimCount!, 0);
    expect(o.victims).toBe(knownVictims);
    expect(o.incidentsWithUnknownVictimCount).toBe(scoped.filter((c) => c.victimCount === null).length);
    expect(o.months).toBe(12);
    expect(o.averagePerMonth).toBeCloseTo(46 / 12);
    expect(o.countiesWithCases).toBe(Object.values(summarize(cases, y2026.period).byCounty).filter((n) => n > 0).length);
  });

  it("covers months from the monitoring start to the cut-off only", () => {
    expect(coveredMonths({ kind: "all" }, "2024-01-01", "2026-12-15")).toHaveLength(36);
    expect(coveredMonths({ kind: "year", year: 2026 }, "2024-01-01", "2026-05-03")).toHaveLength(5);
    expect(coveredMonths({ kind: "year", year: 2023 }, "2024-01-01", "2026-05-03")).toHaveLength(0);
    expect(monthsBetween("2025-11", "2026-02")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
});

describe("time series", () => {
  it("monthly counts sum to the period total (dated cases)", () => {
    const scoped = filterScope(cases, y2026);
    const months = coveredMonths(y2026.period, data.meta.coverageStart, cutoff);
    const series = monthlySeries(scoped, months, cutoff);
    expect(series).toHaveLength(12);
    expect(series.reduce((s, p) => s + p.count, 0)).toBe(scoped.filter((c) => c.referenceDate.length >= 7).length);
    expect(series.at(-1)!.partial).toBe(true);
  });

  it("marks months after the cut-off as unavailable instead of zero", () => {
    const year = { kind: "year" as const, year: 2026 };
    const months = coveredMonths(year, "2024-01-01", "2026-05-03");
    const display = monthsBetween("2026-01", "2026-12");
    const series = monthlySeries(filterScope(cases, { period: year, county: null }), months, "2026-05-03", display);
    expect(series.filter((p) => p.available)).toHaveLength(5);
    expect(series[4].partial).toBe(true);
    expect(series[5]).toMatchObject({ available: false, count: 0 });
  });

  it("flags the current year as partial", () => {
    const years = yearlySeries(cases, null, range, cutoff);
    expect(years.map((y) => [y.year, y.count, y.partial])).toEqual([
      [2024, 41, false],
      [2025, 48, false],
      [2026, 46, true],
    ]);
  });

  it("compares equivalent spans and refuses multi-year or out-of-range comparisons", () => {
    const cmp = compareWithPreviousYear(cases, y2026, range, cutoff)!;
    expect(cmp).toMatchObject({ year: 2026, previousYear: 2025, current: 46, throughMonthDay: "12-15", fullYear: false });
    expect(cmp.previous).toBeLessThanOrEqual(48);
    const full = compareWithPreviousYear(cases, { ...y2026, period: { kind: "year", year: 2025 } }, range, cutoff)!;
    expect(full).toMatchObject({ current: 48, previous: 41, fullYear: true });
    expect(compareWithPreviousYear(cases, { ...y2026, period: { kind: "year", year: 2024 } }, range, cutoff)).toBeNull();
    expect(compareWithPreviousYear(cases, all, range, cutoff)).toBeNull();
  });
});

describe("distributions", () => {
  it("ranks all 42 counties and sums to the assigned total", () => {
    const ranking = countyRanking(filterScope(cases, all));
    expect(ranking).toHaveLength(42);
    expect(ranking[0].code).toBe("B");
    expect(ranking.reduce((s, r) => s + r.count, 0)).toBe(summarize(cases, { kind: "all" }).assignedToCounty);
  });

  it("groups counties with the same count and leaves out those without cases", () => {
    const ranking = countyRanking(filterScope(cases, y2026));
    const tiers = countyTiers(ranking);
    expect(tiers[0]).toEqual({ count: 12, codes: ["B"] });
    expect(tiers.map((t) => t.count)).toEqual([...new Set(ranking.map((r) => r.count).filter((n) => n > 0))]);
    expect(tiers.reduce((s, t) => s + t.count * t.codes.length, 0)).toBe(ranking.reduce((s, r) => s + r.count, 0));
    expect(countyTiers([])).toEqual([]);
  });

  it("names the largest known group only when there is one", () => {
    const d = (counts: Record<string, number>) => ({
      categories: Object.entries(counts).map(([key, count]) => ({ key, label: key, count })),
      total: 0,
      known: 0,
    });
    expect(largestCategory(d({ a: 2, b: 5, unknown: 9 }), "unknown")?.key).toBe("b");
    expect(largestCategory(d({ a: 5, b: 5, unknown: 1 }), "unknown")).toBeNull();
    expect(largestCategory(d({ a: 0, b: 0, unknown: 4 }), "unknown")).toBeNull();
  });

  it("counts ages per victim and keeps unknown as its own group", () => {
    const scoped = filterScope(cases, all);
    const d = ageDistribution(scoped);
    expect(d.categories.map((c) => c.key)).toContain("unknown");
    expect(d.categories.reduce((s, c) => s + c.count, 0)).toBe(d.total);
    // Same victims as the overview total.
    expect(d.total).toBe(overview(scoped, 1).victims);
    expect(d.known).toBe(d.total - d.categories.find((c) => c.key === "unknown")!.count);
  });

  it("counts relationships per incident", () => {
    const d = relationshipDistribution(filterScope(cases, all));
    expect(d.total).toBe(cases.length);
    expect(d.categories).toHaveLength(8);
  });

  it("never reads unknown as a negative answer", () => {
    for (const ind of ADDITIONAL_INDICATORS) {
      const t = triStateCount(cases, ind.value);
      expect(t.yes + t.no + t.unknown).toBe(cases.length);
    }
    const partner = triStateCount(cases, ADDITIONAL_INDICATORS[0].value);
    expect(partner.unknown).toBe(cases.filter((c) => c.relationship === null).length);
  });
});

describe("privacy and presentation", () => {
  it("suppresses small demographic groups", () => {
    expect(isSuppressed(1, { minorGroup: true, narrowScope: false })).toBe(true);
    expect(isSuppressed(2, { narrowScope: true })).toBe(true);
    expect(isSuppressed(2, { narrowScope: false })).toBe(false);
    expect(isSuppressed(0, { minorGroup: true, narrowScope: true })).toBe(false);
    expect(isSuppressed(3, { minorGroup: true, narrowScope: true })).toBe(false);
  });

  it("rounds shares to whole percent and handles empty denominators", () => {
    expect(share(1, 3)).toBe(33);
    expect(share(2, 3)).toBe(67);
    expect(share(1, 0)).toBeNull();
  });
});

describe("number formatting", () => {
  it("uses one decimal and the Romanian comma", async () => {
    const { formatDecimal } = await import("@/lib/statistics/chart");
    expect(formatDecimal(46 / 12)).toBe("3,8");
  });
});

describe("equivalent periods", () => {
  it("counts each year up to the same day and month", async () => {
    const { equivalentPeriodCounts } = await import("@/lib/statistics/stats");
    const eq = equivalentPeriodCounts(cases, null, [2024, 2025, 2026], cutoff);
    expect(eq.throughMonthDay).toBe("12-15");
    expect(eq.counts.at(-1)).toEqual({ year: 2026, count: 46 });
    expect(eq.counts[1].count).toBe(compareWithPreviousYear(cases, y2026, range, cutoff)!.previous);
  });
});
