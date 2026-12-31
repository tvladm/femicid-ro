import { formatRomanianDate } from "@/lib/formatting/dates";
import type { PublicCase } from "@/lib/data/public-case";

/**
 * Incident date, or an explicit "unknown" label. The publication date is
 * never silently substituted for the incident date.
 */
export function CaseDate({ item }: { item: PublicCase }) {
  if (item.incidentDate) {
    return <time dateTime={item.incidentDate.value}>{formatRomanianDate(item.incidentDate.value)}</time>;
  }
  return <span>Data incidentului necunoscută</span>;
}

/** "publicat pe 3 mai 2025" — shown when the incident date is unknown. */
export function PublishedOn({ date }: { date: string }) {
  return (
    <span>
      publicat pe{" "}
      <time dateTime={date} className="whitespace-nowrap">{formatRomanianDate(date)}</time>
    </span>
  );
}
