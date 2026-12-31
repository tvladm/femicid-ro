/**
 * Colours of the chart marks. Crimson marks exactly what the sentence above
 * the chart speaks about; grey is information that was not reported.
 */
export type MarkTone = "value" | "named" | "unknown";

export const MARK_CLASS: Record<MarkTone, string> = {
  value: "bg-mark group-hover/mark:bg-mark-hover",
  named: "bg-mark-top group-hover/mark:bg-accent-dark",
  unknown: "bg-mark-unknown",
};

export interface Mark {
  key: string;
  label: string;
  count: number;
  /** Printed next to the mark; also replaces suppressed counts ("1–2"). */
  value: string;
  /** Whether the length may be drawn (never for suppressed or missing values). */
  drawn: boolean;
  tone: MarkTone;
  /** The mark in words, for assistive technology. */
  description: string;
  /** Cases behind the mark, in the archive. */
  href?: string;
}
