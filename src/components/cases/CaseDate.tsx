import { formatRomanianDate } from "@/lib/formatting/dates";
import type { PublicCase } from "@/lib/data/public-case";

/**
 * Incident date, or a label that there is none: unknown, or an attack from
 * before the covered period (datedByReport). The publication date is never
 * silently substituted for the incident date.
 */
export function CaseDate({ item }: { item: PublicCase }) {
  if (item.incidentDate) {
    return <time dateTime={item.incidentDate.value}>{formatRomanianDate(item.incidentDate.value)}</time>;
  }
  return <span>Fără data incidentului</span>;
}

/** "publicat pe 3 mai 2025" — shown when there is no incident date. */
export function PublishedOn({ date, startsLine = false }: { date: string; startsLine?: boolean }) {
  return (
    <span>
      {startsLine ? "Publicat" : "publicat"} pe{" "}
      <time dateTime={date} className="whitespace-nowrap">{formatRomanianDate(date)}</time>
    </span>
  );
}
