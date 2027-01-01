import { RELATIONSHIPS, type AgeGroupKey, type RelationshipKey } from "@/lib/classification/categories";
import { ROMANIAN_MONTHS } from "@/lib/formatting/dates";
import { CASE_NOUN, VICTIM_NOUN, formatNumber, formatQuantity } from "@/lib/formatting/plural";
import { COUNTRIES, getRegion, type CountryKey, type RegionCode } from "@/lib/geography/countries";
import type { Period, YearRange } from "./periods";
import {
  SMALL_COUNT_THRESHOLD,
  SUPPRESSED_COUNT,
  isSuppressed,
  largestCategory,
  type CountyCount,
  type Distribution,
  type MonthPoint,
  type TriStateCount,
} from "./stats";

/**
 * The sentence above each chart on /statistici, computed from the same
 * numbers. `named` is what the sentence speaks about: the chart draws exactly
 * those marks in crimson.
 */
export interface Finding<K extends string> {
  text: string;
  named: ReadonlySet<K>;
}

/** Most ties a sentence lists by name. */
const MAX_NAMED = 3;

/** Fewest known ages for naming the most frequent group. */
const MIN_KNOWN_AGES = 10;

const NONE = "Nu am documentat niciun caz.";

/** "mai" · "mai și iunie" · "mai, iunie și august". */
export function listOf(items: readonly string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} și ${items[items.length - 1]}`;
}

/** "Nu am documentat mai mult de 2 cazuri într-o lună." */
function atMost(max: number, where: string): string {
  return `Nu am documentat mai mult de ${max === 1 ? "un caz" : formatQuantity(max, CASE_NOUN)} ${where}.`;
}

/** Page title in three pieces that stay together on a line: "6 cazuri" · "în Cluj" · "în" 2026. */
export interface StatisticsTitle {
  quantity: string;
  place: string | null;
  /** "2026" · "2024–2026" · `null` before the first case of the country is added. */
  years: string | null;
}

export function statisticsTitle(total: number, county: RegionCode | null, period: Period, range: YearRange | null): StatisticsTitle {
  const place = county ? `în ${getRegion(county).name}` : null;
  // Not "Niciun caz în 2026", which would read as if there had been none.
  if (!range) return { quantity: "Niciun caz adăugat încă", place, years: null };
  return {
    quantity: total === 0 ? "Niciun caz" : formatQuantity(total, CASE_NOUN),
    place,
    years: period.kind === "year" ? String(period.year) : range.first === range.last ? String(range.first) : `${range.first}–${range.last}`,
  };
}

export function monthFinding(points: readonly MonthPoint[], period: Period, currentYear: number): Finding<string> {
  const months = points.filter((p) => p.available && p.count > 0);
  if (months.length === 0) return { text: NONE, named: new Set() };
  const max = Math.max(...months.map((m) => m.count));
  const top = months.filter((m) => m.count === max);
  const named = new Set(top.map((m) => m.key));
  const nameOf = (m: MonthPoint) => ROMANIAN_MONTHS[m.month - 1] + (period.kind === "all" ? ` ${m.year}` : "");

  if (top.length === 1) {
    if (months.length === 1 && max === 1) return { text: `Singurul caz este din ${nameOf(top[0])}.`, named };
    const among = period.kind === "all" ? "într-o lună" : `din ${period.year === currentYear ? "acest an" : period.year}`;
    return { text: `În ${nameOf(top[0])} am documentat ${formatQuantity(max, CASE_NOUN)}, cele mai multe ${among}.`, named };
  }
  if (top.length <= MAX_NAMED && max > 1) {
    return { text: `Cele mai multe cazuri, câte ${formatNumber(max)}, au fost în ${listOf(top.map(nameOf))}.`, named };
  }
  return { text: atMost(max, "într-o lună"), named: new Set() };
}

export function countyFinding(
  ranking: readonly CountyCount[],
  unassigned: number,
  country: CountryKey,
  selected: RegionCode | null,
): Finding<RegionCode> {
  const { noun } = COUNTRIES[country];
  const total = ranking.reduce((sum, r) => sum + r.count, 0);
  const withCases = ranking.filter((r) => r.count > 0);
  if (total === 0) return { text: NONE, named: new Set() };

  if (selected) {
    const { name } = getRegion(selected);
    const count = ranking.find((r) => r.code === selected)?.count ?? 0;
    if (count === 0) return { text: `În ${name} nu am documentat niciun caz.`, named: new Set([selected]) };
    const of = unassigned > 0 ? `cu ${noun.theOne} cunoscut` : "din țară";
    return {
      text: total === 1 ? `Singurul caz este din ${name}.` : `În ${name} am documentat ${formatNumber(count)} din cele ${formatQuantity(total, CASE_NOUN)} ${of}.`,
      named: new Set([selected]),
    };
  }

  const max = withCases[0].count;
  const top = withCases.filter((r) => r.count === max);
  const names = top.map((r) => getRegion(r.code).name);
  const named = new Set(top.map((r) => r.code));
  if (total === 1) return { text: `Singurul caz este din ${names[0]}.`, named };
  if (top.length === 1) return { text: `În ${names[0]} am documentat ${formatQuantity(max, CASE_NOUN)}, cele mai multe din țară.`, named };
  if (top.length <= MAX_NAMED && max > 1) {
    return { text: `Cele mai multe cazuri, câte ${formatNumber(max)}, au fost în ${listOf(names)}.`, named };
  }
  return { text: atMost(max, `într-un ${noun.one}`), named: new Set() };
}

/** Age groups as they read in a sentence. */
const AGE_PHRASE: Record<Exclude<AgeGroupKey, "unknown">, string> = {
  under18: "sub 18 ani",
  "18-24": "între 18 și 24 de ani",
  "25-34": "între 25 și 34 de ani",
  "35-44": "între 35 și 44 de ani",
  "45-54": "între 45 și 54 de ani",
  "55-64": "între 55 și 64 de ani",
  "65plus": "65 de ani sau mai mult",
};

/** Names the largest group only with enough known ages, and never minors. */
export function ageFinding(ages: Distribution<AgeGroupKey>): Finding<AgeGroupKey> {
  if (ages.total === 0) return { text: "Nu știm câte victime au fost.", named: new Set() };
  const coverage =
    ages.total === 1
      ? ages.known === 1
        ? "Știm vârsta victimei."
        : "Nu știm vârsta victimei."
      : ages.known === 0
        ? "Nu știm vârsta niciunei victime."
        : ages.known === ages.total
          ? `Știm vârsta tuturor celor ${formatQuantity(ages.total, VICTIM_NOUN)}.`
          : `Știm vârsta pentru ${formatNumber(ages.known)} din cele ${formatQuantity(ages.total, VICTIM_NOUN)}.`;
  const top = ages.known >= MIN_KNOWN_AGES ? largestCategory(ages, "unknown") : null;
  if (!top || top.key === "under18" || top.key === "unknown") return { text: coverage, named: new Set() };
  return { text: `Cele mai multe victime aveau ${AGE_PHRASE[top.key]}. ${coverage}`, named: new Set([top.key]) };
}

const PARTNERS: ReadonlySet<RelationshipKey> = new Set(RELATIONSHIPS.filter((r) => r.intimatePartner).map((r) => r.key));

/**
 * How often the perpetrator was a current or former partner. In a single
 * county, one or two cases are never stated exactly, neither directly nor as
 * the difference between two printed numbers.
 */
export function relationshipFinding(partner: TriStateCount, narrowScope: boolean): Finding<RelationshipKey> {
  const { yes, no } = partner;
  const known = yes + no;
  if (known === 0) return { text: "Nu știm relația dintre autor și victimă în niciun caz.", named: new Set() };
  if (narrowScope && known < SMALL_COUNT_THRESHOLD) {
    return { text: "Sunt prea puține cazuri cu informație ca să arătăm cifra exactă.", named: new Set() };
  }
  if (known === 1) {
    const was = yes === 1 ? "era partenerul sau fostul partener al victimei" : "nu era partenerul victimei";
    return { text: `În singurul caz în care știm relația, autorul ${was}.`, named: PARTNERS };
  }
  const cases = `din cele ${formatQuantity(known, CASE_NOUN)} în care știm relația, autorul`;
  if (yes === 0) return { text: `În niciunul ${cases} nu era partenerul sau fostul partener al victimei.`, named: PARTNERS };
  const quantity = isSuppressed(yes, { narrowScope })
    ? SUPPRESSED_COUNT
    : isSuppressed(no, { narrowScope })
      ? "cele mai multe"
      : formatNumber(yes);
  return { text: `În ${quantity} ${cases} era partenerul sau fostul partener al victimei.`, named: PARTNERS };
}
