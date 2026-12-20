import type { AreaType, PerpetratorRelationship } from "@/types/case";

/**
 * Public classification categories, their Romanian labels and URL slugs.
 * Shared by the archive filters and the statistics page so both always use
 * identical groupings and wording.
 */

/** Label for information that sources do not report (never read as "no"). */
export const UNKNOWN_LABEL = "Informație indisponibilă";

// ---------------------------------------------------------------------------
// Victim age groups
// ---------------------------------------------------------------------------

export type AgeGroupKey = "under18" | "18-24" | "25-34" | "35-44" | "45-54" | "55-64" | "65plus" | "unknown";

export interface AgeGroup {
  key: AgeGroupKey;
  label: string;
  slug: string;
  /** Inclusive bounds in years; `null` for the "unknown" group. */
  min: number | null;
  max: number | null;
}

export const AGE_GROUPS: readonly AgeGroup[] = [
  { key: "under18", label: "Sub 18 ani", slug: "sub-18", min: 0, max: 17 },
  { key: "18-24", label: "18–24 de ani", slug: "18-24", min: 18, max: 24 },
  { key: "25-34", label: "25–34 de ani", slug: "25-34", min: 25, max: 34 },
  { key: "35-44", label: "35–44 de ani", slug: "35-44", min: 35, max: 44 },
  { key: "45-54", label: "45–54 de ani", slug: "45-54", min: 45, max: 54 },
  { key: "55-64", label: "55–64 de ani", slug: "55-64", min: 55, max: 64 },
  { key: "65plus", label: "65 de ani și peste", slug: "65-plus", min: 65, max: null },
  { key: "unknown", label: UNKNOWN_LABEL, slug: "indisponibil", min: null, max: null },
];

const AGE_BY_KEY = new Map(AGE_GROUPS.map((g) => [g.key, g]));
const AGE_BY_SLUG = new Map(AGE_GROUPS.map((g) => [g.slug, g]));

export function getAgeGroup(key: AgeGroupKey): AgeGroup {
  return AGE_BY_KEY.get(key)!;
}

export function ageGroupBySlug(slug: string): AgeGroup | undefined {
  return AGE_BY_SLUG.get(slug);
}

/**
 * Maps an exact age to its group. Exact ages never leave the server: the
 * public projection only carries the group, so minors are always shown as
 * "Sub 18 ani".
 */
export function ageGroupOf(age: number | null): AgeGroupKey {
  if (age === null || !Number.isFinite(age) || age < 0) return "unknown";
  for (const g of AGE_GROUPS) {
    if (g.min === null) continue;
    if (age >= g.min && (g.max === null || age <= g.max)) return g.key;
  }
  return "unknown";
}

// ---------------------------------------------------------------------------
// Relationship between victim and perpetrator
// ---------------------------------------------------------------------------

export type RelationshipKey = PerpetratorRelationship | "unknown";

export interface RelationshipCategory {
  key: RelationshipKey;
  label: string;
  slug: string;
  /** Current or former intimate partner (UN Women / UNODC "intimate partner femicide"). */
  intimatePartner: boolean;
}

export const RELATIONSHIPS: readonly RelationshipCategory[] = [
  { key: "husband", label: "Soț", slug: "sot", intimatePartner: true },
  { key: "former_husband", label: "Fost soț", slug: "fost-sot", intimatePartner: true },
  { key: "partner", label: "Partener", slug: "partener", intimatePartner: true },
  { key: "former_partner", label: "Fost partener", slug: "fost-partener", intimatePartner: true },
  { key: "family_member", label: "Membru al familiei", slug: "familie", intimatePartner: false },
  { key: "acquaintance", label: "Cunoscut", slug: "cunoscut", intimatePartner: false },
  { key: "stranger", label: "Persoană necunoscută victimei", slug: "persoana-necunoscuta", intimatePartner: false },
  { key: "unknown", label: UNKNOWN_LABEL, slug: "indisponibil", intimatePartner: false },
];

const REL_BY_KEY = new Map(RELATIONSHIPS.map((r) => [r.key, r]));
const REL_BY_SLUG = new Map(RELATIONSHIPS.map((r) => [r.slug, r]));

export function getRelationship(key: RelationshipKey): RelationshipCategory {
  return REL_BY_KEY.get(key)!;
}

export function relationshipBySlug(slug: string): RelationshipCategory | undefined {
  return REL_BY_SLUG.get(slug);
}

export function relationshipKeyOf(value: PerpetratorRelationship | null): RelationshipKey {
  return value ?? "unknown";
}

/** `null` when the relationship is unknown: unknown is not "not a partner". */
export function isIntimatePartner(value: PerpetratorRelationship | null): boolean | null {
  if (value === null) return null;
  return getRelationship(value).intimatePartner;
}

// ---------------------------------------------------------------------------
// Area type
// ---------------------------------------------------------------------------

export type AreaKey = AreaType | "unknown";

export interface AreaCategory {
  key: AreaKey;
  label: string;
  slug: string;
}

export const AREAS: readonly AreaCategory[] = [
  { key: "urban", label: "Mediu urban", slug: "urban" },
  { key: "rural", label: "Mediu rural", slug: "rural" },
  { key: "unknown", label: UNKNOWN_LABEL, slug: "indisponibil" },
];

const AREA_BY_KEY = new Map(AREAS.map((a) => [a.key, a]));
const AREA_BY_SLUG = new Map(AREAS.map((a) => [a.slug, a]));

export function getArea(key: AreaKey): AreaCategory {
  return AREA_BY_KEY.get(key)!;
}

export function areaBySlug(slug: string): AreaCategory | undefined {
  return AREA_BY_SLUG.get(slug);
}
