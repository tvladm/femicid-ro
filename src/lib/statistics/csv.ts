/**
 * Aggregated, anonymized CSV export for /statistici. Only counts per
 * category are exported, never individual cases; small demographic groups are
 * written as "<3" under the same rule as on the page.
 */

export interface CsvRow {
  section: string;
  category: string;
  /** Count, or a suppressed marker such as "<3". */
  value: number | string;
  /** Denominator the count belongs to (e.g. victims with a known age). */
  denominator?: number | null;
  note?: string;
}

export const CSV_HEADERS = ["sectiune", "categorie", "valoare", "numitor", "nota"] as const;

/** RFC 4180 quoting; also neutralizes spreadsheet formula injection. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: readonly CsvRow[]): string {
  const lines = [CSV_HEADERS.join(",")];
  for (const r of rows) {
    lines.push([r.section, r.category, r.value, r.denominator ?? "", r.note ?? ""].map(csvCell).join(","));
  }
  // BOM so spreadsheet applications read Romanian diacritics correctly.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
