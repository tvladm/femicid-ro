/** Month labels under the charts. */
export const MONTH_LABELS = ["Ian", "Feb", "Mar", "Apr", "Mai", "Iun", "Iul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Rounds to one decimal and formats with a Romanian decimal comma ("3,8"). */
export function formatDecimal(value: number): string {
  return new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

export interface ChartScale {
  /** Value at the top of the plot. */
  domain: number;
  /** Distance between two grid lines. */
  step: number;
}

/** Smallest scale used, so that one or two cases never fill a whole chart. */
const MIN_DOMAIN = 5;
const MAX_LINES = 6;

/** Whole-number scale from zero, with at most six grid lines at 1, 2, 5, 10, 20, 50… */
export function chartScale(max: number): ChartScale {
  let step = 1;
  for (let power = 1; max / step > MAX_LINES; power *= 10) {
    step = [2 * power, 5 * power, 10 * power].find((s) => max / s <= MAX_LINES) ?? 10 * power;
  }
  return { step, domain: Math.max(MIN_DOMAIN, Math.ceil(max / step) * step) };
}
