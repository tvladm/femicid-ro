import { getAgeGroup, getArea, getRelationship } from "@/lib/classification/categories";
import { ROMANIAN_MONTHS, formatRomanianDate } from "@/lib/formatting/dates";
import { getCounty } from "@/lib/geography/counties";
import type { ArchiveFilters } from "./filters";

/** One removable description of an active filter, e.g. "Județ: Cluj". */
export interface ActiveFilterTag {
  /** Which filter fields removing this tag clears. */
  clears: Partial<ArchiveFilters>;
  label: string;
}

export function activeFilterTags(f: ArchiveFilters): ActiveFilterTag[] {
  const tags: ActiveFilterTag[] = [];
  const q = f.q.trim();
  if (q) tags.push({ label: `Căutare: „${q}”`, clears: { q: "" } });
  if (f.county) tags.push({ label: `Județ: ${getCounty(f.county).name}`, clears: { county: null } });
  if (f.year !== null) tags.push({ label: `An: ${f.year}`, clears: { year: null } });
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
