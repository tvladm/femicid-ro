import {
  ageGroupBySlug,
  areaBySlug,
  getAgeGroup,
  getArea,
  getRelationship,
  relationshipBySlug,
  relationshipKeyOf,
  type AgeGroupKey,
  type AreaKey,
  type RelationshipKey,
} from "@/lib/classification/categories";
import { getRegion } from "@/lib/geography/countries";
import { stripDiacritics } from "@/lib/geography/counties";
import { parsePlace, writePlace, type Place } from "@/lib/geography/place";
import type { PublicCase } from "@/lib/data/public-case";
import { sortByRecency } from "@/lib/statistics/aggregate";

/**
 * Archive filtering: pure functions shared by the client island and tests.
 *
 * URL parameters (Romanian, ASCII):
 *   q        free-text search
 *   an       year ("2026")
 *   luna     month 1–12 ("10")
 *   judet, raion or tara  the place (src/lib/geography/place.ts)
 *   de_la    incident date range start ("2026-01-31")
 *   pana_la  incident date range end
 *   varsta   victim age group slug ("25-34", "sub-18", "indisponibil")
 *   relatie  relationship slug ("sot", "fost-partener", "indisponibil")
 *   mediu    "urban" | "rural" | "indisponibil"
 *   ordine   "vechi" (default: most recent first)
 *   pagina   page number (default 1)
 *
 * Invalid values are ignored rather than producing errors, so a mistyped
 * shared link still opens the archive.
 */

export type SortOrder = "recent" | "oldest";

/** The archive shows one country at a time. */
export interface ArchiveFilters extends Place {
  q: string;
  year: number | null;
  month: number | null;
  from: string | null;
  to: string | null;
  age: AgeGroupKey | null;
  relationship: RelationshipKey | null;
  area: AreaKey | null;
  sort: SortOrder;
  page: number;
}

export const DEFAULT_FILTERS: ArchiveFilters = {
  country: "ro",
  county: null,
  q: "",
  year: null,
  month: null,
  from: null,
  to: null,
  age: null,
  relationship: null,
  area: null,
  sort: "recent",
  page: 1,
};

export const PAGE_SIZE = 20;

/** Longest accepted search query; longer input is truncated. */
export const MAX_QUERY_LENGTH = 120;

interface ParamSource {
  get(name: string): string | null;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Validates a real calendar day ("2026-02-30" is rejected) without timezone effects. */
export function isValidDay(value: string): boolean {
  const m = ISO_DAY.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return d <= daysInMonth;
}

export function parseArchiveParams(params: ParamSource): ArchiveFilters {
  const get = (name: string) => params.get(name)?.trim() ?? "";

  const yearRaw = get("an");
  const year = /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : null;

  const monthRaw = get("luna");
  const monthNum = /^\d{1,2}$/.test(monthRaw) ? Number(monthRaw) : NaN;
  const month = monthNum >= 1 && monthNum <= 12 ? monthNum : null;

  let from = isValidDay(get("de_la")) ? get("de_la") : null;
  let to = isValidDay(get("pana_la")) ? get("pana_la") : null;
  if (from && to && from > to) [from, to] = [to, from];

  const pageRaw = get("pagina");
  const page = /^\d{1,4}$/.test(pageRaw) && Number(pageRaw) >= 1 ? Number(pageRaw) : 1;

  return {
    ...parsePlace(params),
    q: get("q").slice(0, MAX_QUERY_LENGTH),
    year,
    month,
    from,
    to,
    age: ageGroupBySlug(get("varsta"))?.key ?? null,
    relationship: relationshipBySlug(get("relatie"))?.key ?? null,
    area: areaBySlug(get("mediu"))?.key ?? null,
    sort: get("ordine") === "vechi" ? "oldest" : "recent",
    page,
  };
}

/** Query string (without "?") with defaults omitted, in a stable order. */
export function serializeArchiveFilters(f: ArchiveFilters): string {
  const p = new URLSearchParams();
  const q = f.q.trim();
  if (q) p.set("q", q);
  // Same order as the documented examples: /cazuri?judet=iasi&an=2025
  writePlace(p, f);
  if (f.year !== null) p.set("an", String(f.year));
  if (f.month !== null) p.set("luna", String(f.month));
  if (f.from) p.set("de_la", f.from);
  if (f.to) p.set("pana_la", f.to);
  if (f.age) p.set("varsta", getAgeGroup(f.age).slug);
  if (f.relationship) p.set("relatie", getRelationship(f.relationship).slug);
  if (f.area) p.set("mediu", getArea(f.area).slug);
  if (f.sort === "oldest") p.set("ordine", "vechi");
  if (f.page > 1) p.set("pagina", String(f.page));
  return p.toString();
}

export function archiveHref(f: Partial<ArchiveFilters>): string {
  const qs = serializeArchiveFilters({ ...DEFAULT_FILTERS, ...f });
  return qs ? `/cazuri?${qs}` : "/cazuri";
}

/** Number of active filters, search included; the country, the sort and the page are not filters. */
export function activeFilterCount(f: ArchiveFilters): number {
  return [
    f.q.trim() !== "",
    f.year !== null,
    f.month !== null,
    f.county !== null,
    f.from !== null || f.to !== null,
    f.age !== null,
    f.relationship !== null,
    f.area !== null,
  ].filter(Boolean).length;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

/** Lower-case, diacritics-free, single-spaced text: "Iași" → "iasi". */
export function normalizeSearchText(value: string): string {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Searchable text of a case: its title and source headline, the publication
 * name, county and locality. Victim details (ages, etc.) are deliberately not
 * searchable.
 */
export function searchIndexOf(c: PublicCase): string {
  const parts = [
    c.title,
    c.primarySource.title,
    c.primarySource.publicationName,
    c.countyCode ? getRegion(c.countyCode).name : "",
    c.locality ?? "",
  ];
  return ` ${normalizeSearchText(parts.join(" "))} `;
}

/** Every word of the query must appear (as a word prefix) somewhere in the index. */
export function matchesQuery(index: string, query: string): boolean {
  const tokens = normalizeSearchText(query).split(" ").filter(Boolean);
  return tokens.every((t) => index.includes(` ${t}`));
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------

function referenceMonth(c: PublicCase): number | null {
  return c.referenceDate.length >= 7 ? Number(c.referenceDate.slice(5, 7)) : null;
}

/** First and last day covered by a partial incident date. */
function incidentSpan(c: PublicCase): [string, string] | null {
  const d = c.incidentDate;
  if (!d) return null;
  if (d.precision === "day") return [d.value, d.value];
  if (d.precision === "month") return [`${d.value}-01`, `${d.value}-31`];
  return [`${d.value}-01-01`, `${d.value}-12-31`];
}

/**
 * Date-range filter on the incident date only (never the publication date).
 * Cases whose incident date is unknown are excluded; dates known only to the
 * month or year are included when that span overlaps the range.
 */
function inDateRange(c: PublicCase, from: string | null, to: string | null): boolean {
  if (!from && !to) return true;
  const span = incidentSpan(c);
  if (!span) return false;
  if (from && span[1] < from) return false;
  if (to && span[0] > to) return false;
  return true;
}

function matchesAge(c: PublicCase, age: AgeGroupKey): boolean {
  // A case without any documented victim record has an unknown age.
  if (c.victimAgeGroups.length === 0) return age === "unknown";
  return c.victimAgeGroups.includes(age);
}

export interface IndexedCase {
  item: PublicCase;
  index: string;
}

export function indexCases(cases: readonly PublicCase[]): IndexedCase[] {
  return cases.map((item) => ({ item, index: searchIndexOf(item) }));
}

/** Applies every filter except pagination; returns cases in the requested order. */
export function applyArchiveFilters(cases: readonly IndexedCase[], f: ArchiveFilters): PublicCase[] {
  const q = f.q.trim();
  const result = cases
    .filter(({ item: c, index }) => {
      if (c.country !== f.country) return false;
      if (f.year !== null && c.year !== f.year) return false;
      if (f.month !== null && referenceMonth(c) !== f.month) return false;
      if (f.county !== null && c.countyCode !== f.county) return false;
      if (!inDateRange(c, f.from, f.to)) return false;
      if (f.age !== null && !matchesAge(c, f.age)) return false;
      if (f.relationship !== null && relationshipKeyOf(c.relationship) !== f.relationship) return false;
      if (f.area !== null && (c.areaType ?? "unknown") !== f.area) return false;
      if (q && !matchesQuery(index, q)) return false;
      return true;
    })
    .map(({ item }) => item);
  const sorted = sortByRecency(result);
  return f.sort === "oldest" ? sorted.reverse() : sorted;
}

/**
 * Cases left out of a date-range filter only because their incident date is
 * unknown, counting those whose source was published within the range (the
 * ones a reader could reasonably expect to see).
 */
export function countUnknownDateExclusions(cases: readonly IndexedCase[], f: ArchiveFilters): number {
  if (!f.from && !f.to) return 0;
  return applyArchiveFilters(cases, { ...f, from: null, to: null }).filter((c) => {
    if (c.incidentDate !== null) return false;
    const published = c.primarySource.publishedOn;
    return (!f.from || published >= f.from) && (!f.to || published <= f.to);
  }).length;
}

export interface Page<T> {
  items: T[];
  /** Clamped to the available range. */
  page: number;
  pageCount: number;
  /** 1-based position of the first and last item on the page (0 when empty). */
  start: number;
  end: number;
}

export function paginate<T>(items: readonly T[], page: number, size: number = PAGE_SIZE): Page<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pageCount);
  const offset = (current - 1) * size;
  const slice = items.slice(offset, offset + size);
  return {
    items: slice,
    page: current,
    pageCount,
    start: slice.length ? offset + 1 : 0,
    end: offset + slice.length,
  };
}

/**
 * Page numbers to show, with `null` for gaps: [1, null, 4, 5, 6, null, 12].
 */
export function pageWindow(current: number, count: number): (number | null)[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const pages = new Set([1, count, current - 1, current, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((p) => pages.add(p));
  if (current >= count - 2) [count - 3, count - 2, count - 1].forEach((p) => pages.add(p));
  const sorted = [...pages].filter((p) => p >= 1 && p <= count).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}
