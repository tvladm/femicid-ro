import type { CountryKey } from "@/lib/geography/countries";
import type { Period } from "@/lib/statistics/periods";

/**
 * Single definition of the choropleth colour scale.
 *
 * Both the county fills and the legend are generated from the same steps, so
 * they can never drift apart. Thresholds are fixed (not data-driven): every
 * single year uses the same steps, so years stay comparable, and all years
 * together use wider steps with the same five colours.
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
}

const COLORS: readonly Pick<ColorBin, "fill" | "labelColor">[] = [
  { fill: "#F4EDF1", labelColor: "#341C26" },
  { fill: "#FFCBDB", labelColor: "#42101F" },
  { fill: "#FC92B6", labelColor: "#42101F" },
  { fill: "#CC396F", labelColor: "#FFFFFF" },
  { fill: "#930744", labelColor: "#FFFFFF" },
];

/** Bins starting at the given counts (at most five); the last one is open-ended. */
function steps(...starts: number[]): readonly ColorBin[] {
  return starts.map((min, i) => {
    const max = i === starts.length - 1 ? Infinity : starts[i + 1] - 1;
    const label = max === Infinity ? `${min}+` : max === min ? String(min) : `${min}–${max}`;
    return { min, max, label, ...COLORS[i] };
  });
}

export const YEAR_BINS = steps(0, 1, 2, 3, 4);
export const ALL_YEARS_BINS = steps(0, 1, 3, 6, 10);

/** The Republic of Moldova is much smaller, so its steps end sooner; the same number has the same colour on both maps. */
const BINS: Record<CountryKey, Record<Period["kind"], readonly ColorBin[]>> = {
  ro: { year: YEAR_BINS, all: ALL_YEARS_BINS },
  md: { year: steps(0, 1, 2, 3), all: steps(0, 1, 3, 6) },
};

export function binsFor(period: Period, country: CountryKey = "ro"): readonly ColorBin[] {
  return BINS[country][period.kind];
}

/** Counties without systematic monitoring coverage for the selected period. */
export const NO_COVERAGE_STYLE = {
  label: "Fără acoperire",
  /** Base fill under the hatch pattern. */
  fill: "#FAF6F8",
  hatch: "#D9C9D0",
  labelColor: "#786770",
} as const;

export function getColorBin(count: number, bins: readonly ColorBin[]): ColorBin {
  if (!Number.isFinite(count) || count < 0) {
    throw new Error(`Invalid case count: ${count}`);
  }
  const n = Math.floor(count);
  // The last bin is open-ended, so a bin is always found for n >= 0.
  return bins.find((b) => n >= b.min && n <= b.max) ?? bins[bins.length - 1];
}
