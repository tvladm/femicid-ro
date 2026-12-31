import { describe, expect, it } from "vitest";
import { ALL_YEARS_BINS, NO_COVERAGE_STYLE, YEAR_BINS, binsFor, getColorBin } from "@/lib/map/color-scale";

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe.each([
  ["a single year", YEAR_BINS],
  ["all years together", ALL_YEARS_BINS],
])("choropleth colour scale for %s", (_name, bins) => {
  it("has contiguous, non-overlapping bins starting at 0", () => {
    expect(bins[0]).toMatchObject({ min: 0, max: 0 });
    for (let i = 1; i < bins.length; i++) expect(bins[i].min).toBe(bins[i - 1].max + 1);
    expect(bins.at(-1)!.max).toBe(Infinity);
  });

  it("gets progressively darker, with readable county codes on every step", () => {
    for (let i = 1; i < bins.length; i++) expect(luminance(bins[i].fill)).toBeLessThan(luminance(bins[i - 1].fill));
    for (const bin of bins) expect(contrast(bin.fill, bin.labelColor)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(NO_COVERAGE_STYLE.fill, NO_COVERAGE_STYLE.labelColor)).toBeGreaterThanOrEqual(4.5);
  });

  it("rejects invalid counts", () => {
    expect(() => getColorBin(-1, bins)).toThrow();
    expect(() => getColorBin(Number.NaN, bins)).toThrow();
  });
});

describe("colour steps", () => {
  it("are the same for every year and wider for all years together", () => {
    expect(YEAR_BINS.map((b) => b.label)).toEqual(["0", "1", "2", "3", "4+"]);
    expect(ALL_YEARS_BINS.map((b) => b.label)).toEqual(["0", "1–2", "3–5", "6–9", "10+"]);
    expect(binsFor({ kind: "year", year: 2024 })).toBe(binsFor({ kind: "year", year: 2026 }));
    expect(binsFor({ kind: "all" })).toBe(ALL_YEARS_BINS);
  });

  it("end sooner for the Republic of Moldova, where a number of cases keeps its colour", () => {
    const year = binsFor({ kind: "year", year: 2026 }, "md");
    expect(year.map((b) => b.label)).toEqual(["0", "1", "2", "3+"]);
    expect(binsFor({ kind: "all" }, "md").map((b) => b.label)).toEqual(["0", "1–2", "3–5", "6+"]);
    for (const n of [0, 1, 2, 3]) expect(getColorBin(n, year).fill).toBe(getColorBin(n, YEAR_BINS).fill);
  });

  it("map counts to their step", () => {
    const labels = (bins: typeof YEAR_BINS, counts: number[]) => counts.map((n) => getColorBin(n, bins).label);
    expect(labels(YEAR_BINS, [0, 1, 2, 3, 4, 5, 250])).toEqual(["0", "1", "2", "3", "4+", "4+", "4+"]);
    expect(labels(ALL_YEARS_BINS, [0, 1, 2, 3, 5, 6, 9, 10, 250])).toEqual(["0", "1–2", "1–2", "3–5", "3–5", "6–9", "6–9", "10+", "10+"]);
  });
});
