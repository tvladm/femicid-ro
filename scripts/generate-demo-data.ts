/**
 * Generates the deterministic, clearly fictional demonstration dataset.
 *
 *   npm run demo:generate
 *
 * Output: src/data/demo/dataset.json (committed). The website never generates
 * data at runtime, so every count, colour, tooltip and popover is stable.
 *
 * ETHICAL CONSTRAINTS (see SPEC.md §32):
 * - Every headline contains an explicit fictional marker ("fictiv",
 *   "demonstrativ", "exemplu", "test", "probă").
 * - Publication names are invented and explicitly fictional.
 * - No real localities, people or newspapers are named.
 * - Source links point to local demonstration pages
 *   (/demonstrativ/articol/<id>), never to real news websites.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COUNTIES, type CountyCode } from "../src/lib/geography/counties.ts";
import type {
  Case,
  Dataset,
  PerpetratorRelationship,
  SourceArticle,
} from "../src/types/case.ts";

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/demo/dataset.json");

// Deterministic PRNG (mulberry32). Changing SEED regenerates a different
// but equally stable dataset.
const SEED = 20261215;
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
const chance = (p: number) => rand() < p;
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));

/**
 * Relative weights used only to make the fictional distribution visually
 * varied (larger urban areas get more fictional cases). Not real statistics.
 */
const WEIGHTS: Partial<Record<CountyCode, number>> = {
  B: 9, IS: 5, CJ: 4.5, PH: 4, TM: 4, CT: 4, BC: 3.5, SV: 3.5, DJ: 3, BH: 3,
  AG: 3, GL: 3, MS: 2.5, BV: 3, NT: 2.5, BZ: 2, DB: 2, VS: 2, BT: 2, AR: 2,
  IF: 2, HD: 2, MM: 2, OT: 1.5, TR: 1.2, VL: 1.5, SB: 1.5, AB: 1.3, GJ: 1.2,
  BR: 1.2, SM: 1.2, VN: 1.3, IL: 0.9, CL: 0.9, GR: 0.8, HR: 0.8, CV: 0.4,
  SJ: 0.8, BN: 0.9, CS: 0.9, MH: 0.7, TL: 0.6,
};

/** Fixed per-year configuration so key test scenarios always exist. */
const YEARS = [
  // 2024: two counties without monitoring coverage (tests the "no coverage" state).
  { year: 2024, total: 41, lastDay: "2024-12-31", gaps: ["MH", "SJ"] as CountyCode[], forced: { B: 7 } },
  { year: 2025, total: 48, lastDay: "2025-12-31", gaps: [] as CountyCode[], forced: { B: 9, IS: 5 } },
  // 2026 is the current (partial) year. Bucharest gets 11+ to exercise the
  // darkest colour bin and a scrolling popover.
  { year: 2026, total: 46, lastDay: "2026-12-14", gaps: [] as CountyCode[], forced: { B: 12, CJ: 6 } },
];

/** Counties guaranteed to have zero cases in a given year (tests empty state). */
const FORCED_ZERO: Record<number, CountyCode[]> = {
  2024: ["CV", "TL", "GR"],
  2025: ["CV", "HR", "SJ"],
  2026: ["CV", "TL", "MH", "CS"],
};

const PUBLICATIONS = [
  "Gazeta Exemplu",
  "Cotidianul Fictiv",
  "Jurnalul Demonstrativ",
  "Știri de Test",
  "Revista Exemplu de Nord",
  "Portalul Fictiv de Sud",
  "Ziarul Demo Regional",
  "Agenția de Știri Fictivă",
  "Foaia Locală de Probă",
];

// Headline templates. `{loc}` becomes "județul Cluj" / "municipiul București".
const PRIMARY_TITLES = [
  "Caz fictiv de femicid documentat în {loc}",
  "Exemplu scurt: caz fictiv în {loc}",
  "Știre fictivă: procurorii investighează moartea unei femei în {loc}",
  "Titlu demonstrativ despre un caz de femicid dintr-o comună fictivă din {loc}",
  "Caz demonstrativ în {loc}: autoritățile anunță reținerea unui suspect fictiv",
  "Articol demonstrativ: femeie decedată în urma unui caz fictiv de violență domestică în {loc}",
  "Titlu de probă: un caz fictiv din {loc} readuce în discuție ordinele de protecție",
  "Caz fictiv: anchetă deschisă după decesul unei femei în {loc}",
  "Relatare demonstrativă despre un caz documentat în {loc}",
  "Știre de test despre un caz fictiv din {loc}, publicată pentru verificarea interfeței",
  "Text de test pentru un titlu lung: o anchetă fictivă privind un caz de femicid din {loc} continuă după ce mai multe instituții au transmis informații contradictorii despre circumstanțe",
  "Exemplu de titlu: caz fictiv de violență domestică cu deznodământ tragic în {loc}",
];

const FOLLOW_UP_TITLES = [
  "Actualizare fictivă: noi detalii într-un caz demonstrativ din {loc}",
  "Reluare demonstrativă a știrii despre cazul fictiv din {loc}",
  "Exemplu de articol secundar despre același caz fictiv din {loc}",
  "Titlu de probă: ancheta în cazul fictiv din {loc} continuă",
];

const RELATIONSHIPS: (PerpetratorRelationship | null)[] = [
  "husband", "husband", "husband", "former_husband", "partner", "partner",
  "former_partner", "former_partner", "family_member", "acquaintance",
  "stranger", null, null,
];

function weightedCounty(exclude: Set<CountyCode>): CountyCode {
  const pool = COUNTIES.filter((c) => !exclude.has(c.code));
  const total = pool.reduce((s, c) => s + (WEIGHTS[c.code] ?? 1), 0);
  let r = rand() * total;
  for (const c of pool) {
    r -= WEIGHTS[c.code] ?? 1;
    if (r <= 0) return c.code;
  }
  return pool[pool.length - 1].code;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function randomDate(year: number, lastDay: string): string {
  const end = new Date(`${lastDay}T12:00:00Z`).getTime();
  const start = new Date(`${year}-01-01T12:00:00Z`).getTime();
  const d = new Date(start + rand() * (end - start));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function minDate(a: string, b: string) {
  return a < b ? a : b;
}

const locative = (code: CountyCode | null) =>
  code ? COUNTIES.find((c) => c.code === code)!.locative : "o localitate neprecizată";

const cases: Case[] = [];
let articleSeq = 0;

for (const cfg of YEARS) {
  const assignments: (CountyCode | null)[] = [];
  for (const [code, n] of Object.entries(cfg.forced) as [CountyCode, number][]) {
    for (let i = 0; i < n; i++) assignments.push(code);
  }
  const excluded = new Set<CountyCode>([
    ...cfg.gaps,
    ...FORCED_ZERO[cfg.year],
    ...(Object.keys(cfg.forced) as CountyCode[]),
  ]);
  // One case per year in 2025 with an undetermined county ("unknown information").
  if (cfg.year === 2025) assignments.push(null);
  while (assignments.length < cfg.total) assignments.push(weightedCounty(excluded));

  assignments.forEach((countyCode, index) => {
    const id = `demo-${cfg.year}-${pad(index + 1)}`;
    const date = randomDate(cfg.year, cfg.lastDay);

    // Incident date precision: mostly exact, some month-only, some unknown.
    const roll = rand();
    const incidentDate =
      roll < 0.07
        ? null
        : roll < 0.13
          ? { value: date.slice(0, 7), precision: "month" as const }
          : { value: date, precision: "day" as const };

    const articleCount = chance(0.62) ? 1 : chance(0.6) ? 2 : int(3, 4);
    const loc = locative(countyCode);
    const articles: SourceArticle[] = [];
    for (let a = 0; a < articleCount; a++) {
      articleSeq += 1;
      const articleId = `demo-art-${String(articleSeq).padStart(4, "0")}`;
      const template = a === 0 ? pick(PRIMARY_TITLES) : pick(FOLLOW_UP_TITLES);
      const published = minDate(addDays(date, a === 0 ? int(0, 2) : int(2, 20)), cfg.lastDay);
      articles.push({
        id: articleId,
        title: template.replace("{loc}", loc),
        url: `/demonstrativ/articol/${articleId}`,
        publicationName: pick(PUBLICATIONS),
        publishedOn: published,
      });
    }

    const multiVictim = (cfg.year === 2025 && index === 7) || (cfg.year === 2026 && index === 20);
    const victimCount = multiVictim ? 2 : chance(0.9) ? 1 : null;
    const victims =
      victimCount === null
        ? []
        : Array.from({ length: victimCount }, () => ({
            age: chance(0.72) ? int(19, 84) : null,
          }));

    cases.push({
      id,
      incidentDate,
      country: "ro",
      countyCode,
      locality: null,
      areaType: chance(0.25) ? null : chance(0.55) ? "urban" : "rural",
      victimCount,
      victims,
      perpetratorRelationship: pick(RELATIONSHIPS),
      // Filled in by the second pass below (separate random stream).
      previousViolenceReported: null,
      protectionOrderIssued: null,
      previousThreatsDocumented: null,
      displayTitle: null,
      articles,
      primaryArticleId: articles[0].id,
    });
  });
}

/*
 * Second pass with an independent random stream, so that adding fields here
 * never shifts the values generated above (counts, dates, counties).
 * Many values stay `null`: unknown information is the common case.
 */
const rand2 = mulberry32(SEED + 1);
const triState = (pUnknown: number, pTrue: number): boolean | null =>
  rand2() < pUnknown ? null : rand2() < pTrue;
for (const c of cases) {
  c.previousViolenceReported = triState(0.45, 0.62);
  c.protectionOrderIssued = triState(0.6, 0.3);
  c.previousThreatsDocumented = triState(0.55, 0.55);
}
// One fictional case with a minor victim, to exercise the "Sub 18 ani"
// grouping. The exact age is never shown publicly.
const minorCase = cases.find((c) => c.id === "demo-2025-12");
if (minorCase && minorCase.victims.length > 0) minorCase.victims[0].age = 16;

const dataset: Dataset = {
  meta: {
    kind: "demo",
    lastUpdated: "2026-12-15",
    coverageStart: "2024-01-01",
    coverageGaps: YEARS.filter((y) => y.gaps.length > 0).map((y) => ({
      year: y.year,
      countyCodes: y.gaps,
    })),
  },
  cases,
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(dataset, null, 2) + "\n");
console.log(`Wrote ${cases.length} fictional cases (${articleSeq} articles) to ${OUT}`);
