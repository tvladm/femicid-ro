import { getAgeGroup, getArea, getRelationship } from "@/lib/classification/categories";
import { ROMANIAN_MONTHS, formatRomanianDate } from "@/lib/formatting/dates";
import type { ArchiveFilters } from "./filters";

/** One removable description of an active filter, e.g. "Luna: octombrie". */
export interface ActiveFilterTag {
  /** Which filter fields removing this tag clears. */
  clears: Partial<ArchiveFilters>;
  label: string;
}

/**
 * The filters in use that are folded away under "Mai multe filtre". The
 * search text, the county and the year are always visible in their own fields.
 */
export function activeFilterTags(f: ArchiveFilters): ActiveFilterTag[] {
  const tags: ActiveFilterTag[] = [];
  if (f.month !== null) tags.push({ label: `Luna: ${ROMANIAN_MONTHS[f.month - 1]}`, clears: { month: null } });
  if (f.from || f.to) {
    const label =
      f.from && f.to
        ? `Interval: ${formatRomanianDate(f.from)} – ${formatRomanianDate(f.to)}`
        : f.from
          ? `Începând cu ${formatRomanianDate(f.from)}`
          : `Până la ${formatRomanianDate(f.to!)}`;
    tags.push({ label, clears: { from: null, to: null } });
  }
  if (f.age) tags.push({ label: `Vârsta victimei: ${getAgeGroup(f.age).label}`, clears: { age: null } });
  if (f.relationship)
    tags.push({ label: `Relația cu autorul: ${getRelationship(f.relationship).label}`, clears: { relationship: null } });
  if (f.area) tags.push({ label: getArea(f.area).key === "unknown" ? "Mediu: informație indisponibilă" : getArea(f.area).label, clears: { area: null } });
  return tags;
}

/** "Decembrie 2026" (group heading) from a reference date. */
export function monthGroupLabel(referenceDate: string): string {
  const key = referenceDate.slice(0, 7);
  const label = key.length === 7 ? formatRomanianDate(key) : `${key}, luna necunoscută`;
  return label.charAt(0).toUpperCase() + label.slice(1);
}
