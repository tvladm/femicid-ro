import { describe, expect, it } from "vitest";
import { CASE_COLOR_BINS, getCaseColor, getColorBin } from "@/lib/map/color-scale";

describe("choropleth colour scale", () => {
  it("has contiguous, non-overlapping bins starting at 0", () => {
    expect(CASE_COLOR_BINS[0].min).toBe(0);
    for (let i = 1; i < CASE_COLOR_BINS.length; i++) {
      expect(CASE_COLOR_BINS[i].min).toBe(CASE_COLOR_BINS[i - 1].max + 1);
    }
    expect(CASE_COLOR_BINS.at(-1)!.max).toBe(Infinity);
  });

  it("maps counts to the specified bins", () => {
    expect(getColorBin(0).label).toBe("0");
    expect(getColorBin(1).label).toBe("1");
    expect(getColorBin(2).label).toBe("2");
    expect(getColorBin(3).label).toBe("3–4");
    expect(getColorBin(4).label).toBe("3–4");
    expect(getColorBin(5).label).toBe("5–7");
    expect(getColorBin(7).label).toBe("5–7");
    expect(getColorBin(8).label).toBe("8–10");
    expect(getColorBin(10).label).toBe("8–10");
    expect(getColorBin(11).label).toBe("11+");
    expect(getColorBin(250).label).toBe("11+");
    expect(getCaseColor(9)).toBe("#8B1E3F");
  });

  it("gets progressively darker", () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const values = CASE_COLOR_BINS.map((b) => luminance(b.fill));
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeLessThan(values[i - 1]);
  });

  it("rejects invalid counts", () => {
    expect(() => getColorBin(-1)).toThrow();
    expect(() => getColorBin(Number.NaN)).toThrow();
  });
});
