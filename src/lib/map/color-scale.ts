/**
 * Single definition of the choropleth colour scale.
 *
 * Both the county fills and the legend are generated from CASE_COLOR_BINS,
 * so they can never drift apart. Thresholds are fixed (not data-driven) so
 * colours stay comparable between periods.
 */

export interface ColorBin {
  /** Inclusive lower bound. */
  min: number;
  /** Inclusive upper bound (`Infinity` for the open-ended last bin). */
  max: number;
  /** Legend label, using an en dash for ranges. */
  label: string;
  fill: string;
  /** Text colour for county labels drawn on top of this fill. */
  labelColor: string;
  /** Whether the fill is dark enough to need light outlines/labels. */
  dark: boolean;
}

export const CASE_COLOR_BINS: readonly ColorBin[] = [
  { min: 0, max: 0, label: "0", fill: "#ECE9E6", labelColor: "#6B6461", dark: false },
  { min: 1, max: 1, label: "1", fill: "#F2D9E0", labelColor: "#5E4A50", dark: false },
  { min: 2, max: 2, label: "2", fill: "#E6B3C2", labelColor: "#56313D", dark: false },
  { min: 3, max: 4, label: "3–4", fill: "#D1849B", labelColor: "#3F1624", dark: false },
  { min: 5, max: 7, label: "5–7", fill: "#B04F6F", labelColor: "#FFFFFF", dark: true },
  { min: 8, max: 10, label: "8–10", fill: "#8B1E3F", labelColor: "#FFFFFF", dark: true },
  { min: 11, max: Infinity, label: "11+", fill: "#5E1229", labelColor: "#FFFFFF", dark: true },
];

/** Counties without systematic monitoring coverage for the selected period. */
export const NO_COVERAGE_STYLE = {
  label: "Fără acoperire",
  /** Base fill under the hatch pattern. */
  fill: "#F4F2F0",
  hatch: "#C9C3BE",
  labelColor: "#8A837F",
  patternId: "map-no-coverage",
} as const;

export function getColorBin(count: number): ColorBin {
  if (!Number.isFinite(count) || count < 0) {
    throw new Error(`Invalid case count: ${count}`);
  }
  const n = Math.floor(count);
  const bin = CASE_COLOR_BINS.find((b) => n >= b.min && n <= b.max);
  // The last bin is open-ended, so a bin is always found for n >= 0.
  return bin ?? CASE_COLOR_BINS[CASE_COLOR_BINS.length - 1];
}

/** Maps a case count to its fill colour. */
export function getCaseColor(count: number): string {
  return getColorBin(count).fill;
}
