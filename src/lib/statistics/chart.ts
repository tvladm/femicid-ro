/**
 * Shared chart constants and scale helpers.
 *
 * Colour roles (validated for contrast and colour-vision separation against
 * the page background #FBFAF8):
 * - accent: the data being read (burgundy, the site's accent)
 * - accentPartial: incomplete periods (lighter step of the same hue, always labelled)
 * - context: comparison series / "no" answers (warm gray, ΔE 19.5 from accent under deuteranopia)
 * - unknown: information not reported (light gray, ≥ 2:1 against the page, always labelled)
 */
export const CHART_COLORS = {
  accent: "#8B1E3F",
  accentPartial: "#D1849B",
  context: "#8E8782",
  unknown: "#B5AEA8",
  grid: "#E7E4E2",
  axisText: "#6B6662",
  surface: "#FBFAF8",
} as const;

/** Romanian three-letter month abbreviations for axis ticks. */
export const MONTH_ABBREVIATIONS = ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "noi", "dec"] as const;

/**
 * Clean integer ticks from 0 to at least `max`, at most ~`target` steps
 * (counts are integers, so fractional ticks are never produced).
 */
export function niceTicks(max: number, target = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? 10 * magnitude);
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return ticks;
}

/** SVG path for a column with a 4px rounded top and a square base. */
export function columnPath(x: number, y: number, width: number, height: number, radius = 4): string {
  if (height <= 0) return "";
  const r = Math.min(radius, width / 2, height);
  return [
    `M${x},${y + height}`,
    `V${y + r}`,
    `Q${x},${y} ${x + r},${y}`,
    `H${x + width - r}`,
    `Q${x + width},${y} ${x + width},${y + r}`,
    `V${y + height}`,
    "Z",
  ].join(" ");
}

/** Rounds to one decimal and formats with a Romanian decimal comma ("3,8"). */
export function formatDecimal(value: number): string {
  return new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}
