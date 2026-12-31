/** Romanian three-letter month abbreviations. */
export const MONTH_ABBREVIATIONS = ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "noi", "dec"] as const;

/** Rounds to one decimal and formats with a Romanian decimal comma ("3,8"). */
export function formatDecimal(value: number): string {
  return new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}
