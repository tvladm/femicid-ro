"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { PeriodSelector } from "@/components/map/PeriodSelector";
import { archiveHref } from "@/lib/archive/filters";
import { RELATIONSHIPS, type AgeGroupKey } from "@/lib/classification/categories";
import type { PublicCase } from "@/lib/data/public-case";
import { ROMANIAN_MONTHS, formatRomanianDate } from "@/lib/formatting/dates";
import { CASE_NOUN, VICTIM_NOUN, formatNumber, formatQuantity } from "@/lib/formatting/plural";
import { statisticsLead } from "@/lib/formatting/summary";
import { COUNTIES_BY_NAME, getCounty, getCountyBySlug, type CountyCode } from "@/lib/geography/counties";
import { coverageGapsFor } from "@/lib/statistics/aggregate";
import { formatDecimal } from "@/lib/statistics/chart";
import { toCsv, type CsvRow } from "@/lib/statistics/csv";
import { buildPeriodOptions, parsePeriodKey, periodKey, type Period, type PeriodKey, type YearRange } from "@/lib/statistics/periods";
import {
  ADDITIONAL_INDICATORS,
  ageDistribution,
  areaDistribution,
  casesWithoutMonth,
  compareWithPreviousYear,
  countyRanking,
  countyTiers,
  coveredMonths,
  equivalentPeriodCounts,
  filterScope,
  isSuppressed,
  largestCategory,
  monthlySeries,
  monthsBetween,
  overview,
  relationshipDistribution,
  share,
  triStateCount,
  yearlySeries,
  type Distribution,
} from "@/lib/statistics/stats";
import type { CoverageGap } from "@/types/case";
import { CountyMap } from "./CountyMap";
import { DataTable, StatSection } from "./StatParts";
import { CaseGrid, UnitColumn, UnitKey, UnitRow, type Tone } from "./Units";
import { YearCalendar, type CalendarYear } from "./YearCalendar";

export interface StatisticsExplorerProps {
  cases: PublicCase[];
  years: number[];
  range: YearRange | null;
  currentYear: number;
  coverageStart: string;
  coverageGaps: CoverageGap[];
  /** Last day covered by the data ("YYYY-MM-DD"). */
  cutoff: string;
  isDemo: boolean;
}

/** Short labels under the age columns, and the group as it reads in a sentence. */
const AGE_TEXT: Record<Exclude<AgeGroupKey, "unknown">, { tick: string; phrase: string }> = {
  under18: { tick: "sub 18", phrase: "sub 18 ani" },
  "18-24": { tick: "18–24", phrase: "între 18 și 24 de ani" },
  "25-34": { tick: "25–34", phrase: "între 25 și 34 de ani" },
  "35-44": { tick: "35–44", phrase: "între 35 și 44 de ani" },
  "45-54": { tick: "45–54", phrase: "între 45 și 54 de ani" },
  "55-64": { tick: "55–64", phrase: "între 55 și 64 de ani" },
  "65plus": { tick: "65+", phrase: "65 de ani sau mai mult" },
};
const AGE_COLUMN_HEIGHT = 176;

/** What a figure says when nothing in the selection has the information. */
const NOT_KNOWN = "nu se știe";

/** Fewest known ages for naming the most frequent group in a sentence. */
const MIN_AGES_FOR_FINDING = 10;

const INTIMATE = new Set(RELATIONSHIPS.filter((r) => r.intimatePartner).map((r) => r.key));

/** "12-15" → "15 decembrie". */
function dayLabel(monthDay: string): string {
  const [m, d] = monthDay.split("-").map(Number);
  return `${d} ${ROMANIAN_MONTHS[m - 1]}`;
}

/** "într-un caz", "în 16 cazuri". */
function inCases(n: number): string {
  return n === 1 ? "într-un caz" : `în ${formatQuantity(n, CASE_NOUN)}`;
}

function percentText(count: number, denominator: number): string {
  const p = share(count, denominator);
  return p === null ? "—" : `${p}%`;
}

const Strong = ({ children }: { children: ReactNode }) => <strong className="font-medium text-ink">{children}</strong>;

export function StatisticsExplorer({ cases, years, range, currentYear, coverageStart, coverageGaps, cutoff, isDemo }: StatisticsExplorerProps) {
  const searchParams = useSearchParams();
  const anParam = searchParams.get("an") ?? "";
  const period = useMemo<Period>(() => parsePeriodKey(anParam) ?? { kind: "all" }, [anParam]);
  const county: CountyCode | null = getCountyBySlug(searchParams.get("judet") ?? "")?.code ?? null;
  const periodOptions = useMemo(() => buildPeriodOptions(years, currentYear), [years, currentYear]);

  const setScope = useCallback((next: { period?: Period; county?: CountyCode | null }) => {
    const current = new URLSearchParams(window.location.search);
    const p = new URLSearchParams();
    const nextCounty = next.county !== undefined ? next.county : (getCountyBySlug(current.get("judet") ?? "")?.code ?? null);
    const nextPeriod = next.period ?? parsePeriodKey(current.get("an") ?? "") ?? { kind: "all" };
    if (nextCounty) p.set("judet", getCounty(nextCounty).slug);
    if (nextPeriod.kind === "year") p.set("an", String(nextPeriod.year));
    const qs = p.toString();
    window.history.pushState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, []);

  const scope = useMemo(() => ({ period, county }), [period, county]);
  const narrow = county !== null;
  const scoped = useMemo(() => filterScope(cases, scope), [cases, scope]);
  const ov = overview(scoped, coveredMonths(period, coverageStart, cutoff).length);
  const comparison = compareWithPreviousYear(cases, scope, range, cutoff);
  const lead = statisticsLead({ total: ov.incidents, period, county, range, cutoff, comparison });

  // Every year, whatever the period: the selected one is read against the others.
  const calendar = useMemo<CalendarYear[]>(() => {
    const yearly = yearlySeries(cases, county, range, cutoff);
    const sameSpan = equivalentPeriodCounts(cases, county, yearly.map((y) => y.year), cutoff).counts;
    return yearly
      .map((y, i) => {
        const yearPeriod: Period = { kind: "year", year: y.year };
        const inYear = filterScope(cases, { period: yearPeriod, county });
        const months = monthsBetween(`${y.year}-01`, `${y.year}-12`);
        return {
          ...y,
          sameSpan: sameSpan[i].count,
          months: monthlySeries(inYear, coveredMonths(yearPeriod, coverageStart, cutoff), cutoff, months),
        };
      })
      .reverse();
  }, [cases, county, range, cutoff, coverageStart]);
  const cutoffDay = dayLabel(cutoff.slice(5));
  const cutoffLabel = calendar.some((y) => y.partial) ? cutoffDay : null;
  const undatedMonth = casesWithoutMonth(filterScope(cases, { period: { kind: "all" }, county }));
  const hasPartialMonth = calendar.some((y) => y.months.some((m) => m.partial));

  const ranking = useMemo(() => countyRanking(filterScope(cases, { period, county: null })), [cases, period]);
  const countyCounts = useMemo(() => new Map(ranking.map((r) => [r.code, r.count])), [ranking]);
  const tiers = countyTiers(ranking);
  const withoutCases = ranking.filter((r) => r.count === 0);
  const noCoverage = useMemo(() => coverageGapsFor(coverageGaps, period), [coverageGaps, period]);
  const archiveYear = period.kind === "year" ? period.year : null;

  const ages = ageDistribution(scoped);
  const topAge = largestCategory(ages, "unknown");
  const relationships = relationshipDistribution(scoped);
  const areas = areaDistribution(scoped);
  const intimate = triStateCount(scoped, ADDITIONAL_INDICATORS[0].value);
  const intimateKnown = intimate.yes + intimate.no;

  const hidden = (count: number, minorGroup = false) => isSuppressed(count, { minorGroup, narrowScope: narrow });
  /** Count as displayed, with small-group suppression applied. */
  const shown = (count: number, minorGroup = false) => (hidden(count, minorGroup) ? "1–2" : formatNumber(count));
  const suppressedCsv = (count: number, minorGroup = false) => (hidden(count, minorGroup) ? "<3" : count);
  const warningSigns = ADDITIONAL_INDICATORS.slice(1).map((ind) => {
    const t = triStateCount(scoped, ind.value);
    // The squares would show the exact number behind a suppressed "1–2".
    return { key: ind.key, label: ind.label, t, drawable: !hidden(t.yes) && !hidden(t.no) };
  });
  const gridsDrawn = warningSigns.some((w) => w.drawable);
  /** Share in brackets, left out where it would give away a suppressed count. */
  const shareNote = (count: number, denominator: number) => (hidden(count) || count === 0 ? "" : ` (${percentText(count, denominator)})`);

  const distributionTable = <K extends string>(d: Distribution<K>, minorKey?: K) =>
    d.categories.map((c) => [
      c.label,
      shown(c.count, c.key === minorKey),
      c.key === "unknown" || hidden(c.count, c.key === minorKey) ? "—" : percentText(c.count, d.known),
    ]);

  const periodText =
    period.kind === "year"
      ? `${period.year}${period.year === Number(cutoff.slice(0, 4)) && cutoff.slice(5) < "12-31" ? ` (până la ${formatRomanianDate(cutoff)})` : ""}`
      : range
        ? `${range.first} – ${formatRomanianDate(cutoff)}`
        : "toată perioada";

  const downloadCsv = () => {
    const rows: CsvRow[] = [
      { section: "meta", category: "sursa", value: isDemo ? "DATE DEMONSTRATIVE FICTIVE - nu descriu cazuri reale" : "femicid.ro" },
      { section: "meta", category: "perioada", value: periodText },
      { section: "meta", category: "judet", value: county ? getCounty(county).name : "toate" },
      { section: "meta", category: "date_pana_la", value: cutoff },
      {
        section: "meta",
        category: "nota",
        value: "Cazuri documentate din surse publice; nu reprezintă numărul total al femicidelor. Valorile <3 sunt suprimate pentru protecția datelor.",
      },
      { section: "prezentare", category: "incidente", value: ov.incidents },
      { section: "prezentare", category: "victime", value: ov.victims, note: `${ov.incidentsWithUnknownVictimCount} incidente cu număr necunoscut de victime` },
      { section: "prezentare", category: "luni_acoperite", value: ov.months },
      ...calendar
        .filter((y) => period.kind === "all" || y.year === period.year)
        .flatMap((y) => y.months)
        .filter((m) => m.available)
        .map((m) => ({ section: "pe_luni", category: m.key, value: m.count, note: m.partial ? "lună incompletă" : "" })),
      ...calendar.map((y) => ({ section: "pe_ani", category: String(y.year), value: y.count, note: y.partial ? `an incomplet, până la ${cutoff}` : "" })),
      ...calendar.map((y) => ({ section: "perioade_echivalente", category: String(y.year), value: y.sameSpan, note: `1 ianuarie – ${cutoffDay}` })),
      ...ranking.map((r) => ({ section: "judete", category: getCounty(r.code).name, value: r.count })),
      ...ages.categories.map((c) => ({
        section: "varsta_victime",
        category: c.label,
        value: suppressedCsv(c.count, c.key === "under18"),
        denominator: c.key === "unknown" ? ages.total : ages.known,
      })),
      ...relationships.categories.map((c) => ({
        section: "relatie_autor",
        category: c.label,
        value: suppressedCsv(c.count),
        denominator: c.key === "unknown" ? relationships.total : relationships.known,
      })),
      ...areas.categories.map((c) => ({ section: "mediu", category: c.label, value: suppressedCsv(c.count), denominator: c.key === "unknown" ? areas.total : areas.known })),
      ...ADDITIONAL_INDICATORS.flatMap((ind) => {
        const t = triStateCount(scoped, ind.value);
        return [
          { section: ind.key, category: "da", value: suppressedCsv(t.yes), denominator: t.yes + t.no },
          { section: ind.key, category: "nu", value: suppressedCsv(t.no), denominator: t.yes + t.no },
          { section: ind.key, category: "informatie_indisponibila", value: t.unknown, denominator: t.total },
        ];
      }),
    ];
    const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const suffix = [period.kind === "year" ? period.year : "toate", county ? getCounty(county).slug : null].filter(Boolean).join("-");
    a.href = url;
    a.download = `femicid-ro-statistici-${suffix}${isDemo ? "-demonstrativ" : ""}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const areaCount = (key: "urban" | "rural") => areas.categories.find((c) => c.key === key)?.count ?? 0;
  const relationshipMax = Math.max(1, ...relationships.categories.map((c) => c.count));
  const ageMax = Math.max(1, ...ages.categories.map((c) => c.count));
  const countyMax = Math.max(1, ranking[0]?.count ?? 0);

  return (
    <div>
      {/* One row of filters above everything they scope. */}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-y border-line py-3">
        <div className="-ml-2.5 sm:-ml-3">
          <PeriodSelector
            options={periodOptions}
            value={periodKey(period)}
            onChange={(key: PeriodKey) => setScope({ period: parsePeriodKey(key) ?? { kind: "all" } })}
            label="Perioada analizată"
          />
        </div>
        <div className="relative max-sm:w-full">
          <label htmlFor="statistici-judet" className="sr-only">
            Județ
          </label>
          <select
            id="statistici-judet"
            value={county ?? ""}
            onChange={(e) => setScope({ county: (e.target.value || null) as CountyCode | null })}
            className="h-10 w-full appearance-none rounded-xs border border-line-strong bg-surface pr-9 pl-3 text-[0.9375rem] text-ink hover:border-ink sm:w-52"
          >
            <option value="">Toate județele</option>
            {COUNTIES_BY_NAME.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
        </div>
        <button type="button" onClick={downloadCsv} className="link-underline text-[0.9375rem] text-ink sm:ml-auto">
          Descarcă datele (CSV)
        </button>
      </div>

      <section aria-labelledby="prezentare" className="grid gap-x-16 gap-y-5 pt-8 pb-14 sm:pt-10 sm:pb-20 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <h2 id="prezentare" className="sr-only">
          Prezentare generală
        </h2>
        <p className="font-display text-[1.75rem] leading-[1.2] text-ink sm:text-[2.375rem] sm:leading-[1.15]" aria-live="polite">
          {lead.before}
          <span className="whitespace-nowrap text-burgundy">{lead.emphasis}</span>
          {lead.after}
        </p>
        {ov.incidents > 0 && (
          <p className="max-w-[40rem] text-[1.0625rem] leading-relaxed text-pretty text-ink-2 lg:pt-1">
            {ov.victims > 0 && (
              <>
                În ele sunt documentate <Strong>{formatQuantity(ov.victims, VICTIM_NOUN)}</Strong>
                {ov.incidentsWithUnknownVictimCount > 0 &&
                  `; ${inCases(ov.incidentsWithUnknownVictimCount)} numărul victimelor nu este cunoscut`}
                .{" "}
              </>
            )}
            {ov.averagePerMonth !== null && (
              <>
                Media este de <Strong>{formatDecimal(ov.averagePerMonth)} cazuri pe lună</Strong>.{" "}
              </>
            )}
            {!county && (
              <>
                Cazurile s-au petrecut în <Strong>{ov.countiesWithCases} din cele 42 de județe</Strong>
                {ov.unassigned > 0 && ` (${inCases(ov.unassigned)} județul nu este identificat)`}.
              </>
            )}
          </p>
        )}
        {comparison && coverageGaps.some((g) => g.year === comparison.previousYear || g.year === comparison.year) && (
          <p className="max-w-[40rem] text-[0.9375rem] leading-relaxed text-muted">
            Monitorizarea nu a acoperit toate județele în ambii ani comparați.
          </p>
        )}
      </section>

      <StatSection id="evolutie" title="Lună de lună">
        <YearCalendar years={calendar} county={county} emphasisYear={period.kind === "year" ? period.year : null} cutoffLabel={cutoffLabel} />
        <p className="mt-5 max-w-[46rem] text-[0.8125rem] leading-relaxed text-muted">
          Fiecare linie este un caz. Apasă pe o lună ca să vezi cazurile ei.
          {hasPartialMonth && ` Luna în curs este numărată până la ${cutoffDay}.`}
          {undatedMonth > 0 && ` ${formatQuantity(undatedMonth, CASE_NOUN)} cu luna necunoscută ${undatedMonth === 1 ? "apare" : "apar"} doar în totalul anului.`}
        </p>
      </StatSection>

      <StatSection id="geografie" title="Unde" className="mt-16 sm:mt-20">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            {tiers.length === 0 ? (
              <p className="text-ink-2">Niciun caz cu județ identificat în această perioadă.</p>
            ) : (
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">Județe ordonate după numărul de cazuri</caption>
                <thead>
                  <tr className="text-[0.8125rem] text-muted">
                    <th scope="col" className="pr-6 pb-2 font-normal whitespace-nowrap" colSpan={2}>
                      Cazuri pe județ
                    </th>
                    <th scope="col" className="pb-2 font-normal">
                      Județe
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tiers.map((t) => (
                    <tr key={t.count} className="border-t border-line align-top">
                      <td className="w-px py-3 pr-3">
                        <UnitRow count={t.count} max={countyMax} />
                      </td>
                      <td className="tabular w-px py-2 pr-6 text-[0.9375rem] font-medium text-ink">{formatNumber(t.count)}</td>
                      <td className="py-2 text-[0.9375rem] leading-relaxed text-ink">
                        {t.codes.map((code, i) => (
                          <span key={code}>
                            {i > 0 && ", "}
                            <Link
                              href={archiveHref({ county: code, year: archiveYear })}
                              prefetch={false}
                              className={`underline-offset-4 hover:underline ${code === county ? "font-semibold text-burgundy" : ""}`}
                            >
                              {getCounty(code).name}
                            </Link>
                          </span>
                        ))}
                      </td>
                    </tr>
                  ))}
                  {withoutCases.length > 0 && (
                    <tr className="border-t border-line align-top">
                      <td />
                      <td className="tabular py-2 pr-6 text-[0.9375rem] font-medium text-muted">0</td>
                      <td className="py-2 text-[0.9375rem] leading-relaxed text-ink-2">
                        {withoutCases
                          .map((r) => `${getCounty(r.code).name}${noCoverage.has(r.code) ? " (fără monitorizare sistematică)" : ""}`)
                          .join(", ")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
          <div>
            <CountyMap counts={countyCounts} noCoverage={noCoverage} selected={county} onSelect={(code) => setScope({ county: code })} />
            {areas.known > 0 && (
              <p className="mt-5 border-t border-line pt-5 text-[1rem] leading-relaxed text-ink-2">
                {county ? `În ${getCounty(county).locative}, mediul` : "Mediul"} de rezidență este cunoscut în {formatNumber(areas.known)} din{" "}
                {formatQuantity(areas.total, CASE_NOUN)}: <Strong>{shown(areaCount("urban"))} în urban</Strong> și{" "}
                <Strong>{shown(areaCount("rural"))} în rural</Strong>.
              </p>
            )}
          </div>
        </div>
      </StatSection>

      {ov.incidents > 0 && (
        <>
          <div className="mt-16 grid gap-16 sm:mt-20 lg:grid-cols-2 lg:gap-16">
            <StatSection
              id="varsta"
              title="Vârsta victimelor"
              finding={
                <p>
                  Cunoscută pentru {formatNumber(ages.known)} din {formatQuantity(ages.total, VICTIM_NOUN)}.
                  {topAge && topAge.key !== "under18" && ages.known >= MIN_AGES_FOR_FINDING && !hidden(topAge.count) && (
                    <>
                      {" "}
                      Cele mai multe aveau <Strong>{AGE_TEXT[topAge.key as keyof typeof AGE_TEXT].phrase}</Strong>.
                    </>
                  )}
                </p>
              }
            >
              <ol className="grid grid-cols-[repeat(7,minmax(0,1fr))_0.35fr_minmax(0,1fr)] items-end gap-x-1.5 sm:gap-x-2" aria-label="Victime pe grupe de vârstă">
                {ages.categories.map((c) => {
                  const minor = c.key === "under18";
                  const unknown = c.key === "unknown";
                  return (
                    <li key={c.key} className={`flex min-w-0 flex-col ${unknown ? "col-start-9" : ""}`}>
                      <span className="sr-only">
                        {c.label}: {shown(c.count, minor)}
                      </span>
                      <span aria-hidden className={`tabular mb-1.5 text-[0.875rem] leading-none ${c.count === 0 ? "text-muted" : "text-ink"}`}>
                        {shown(c.count, minor)}
                      </span>
                      {!hidden(c.count, minor) && (
                        <UnitColumn count={c.count} max={ageMax} height={AGE_COLUMN_HEIGHT} tone={unknown ? "unknown" : "case"} />
                      )}
                      <span aria-hidden className="mt-0 h-9 border-t border-line-strong pt-2 text-[0.75rem] leading-tight text-ink-2">
                        {unknown ? NOT_KNOWN : AGE_TEXT[c.key as keyof typeof AGE_TEXT].tick}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </StatSection>

            <StatSection
              id="relatie"
              title="Cine era autorul"
              finding={
                intimateKnown > 0 ? (
                  <p>
                    În <Strong>{`${shown(intimate.yes)} din ${formatQuantity(intimateKnown, CASE_NOUN)}`}</Strong> în care relația este cunoscută
                    {shareNote(intimate.yes, intimateKnown)}, autorul era partenerul sau fostul partener al victimei.
                  </p>
                ) : (
                  <p>Relația cu victima nu este cunoscută în niciun caz din selecție.</p>
                )
              }
            >
              <ul className="space-y-2.5" aria-label="Cazuri după relația autorului cu victima">
                {relationships.categories.map((c) => {
                  const tone: Tone = c.key === "unknown" ? "unknown" : INTIMATE.has(c.key) ? "case" : "other";
                  return (
                    <li key={c.key} className="grid grid-cols-[9.5rem_minmax(0,1fr)] items-center gap-x-3 text-[0.9375rem] leading-snug sm:grid-cols-[13rem_minmax(0,1fr)]">
                      <span className="text-ink">{c.key === "unknown" ? "Nu se știe" : c.label}</span>
                      <span className="flex min-w-0 items-center gap-2.5">
                        {!hidden(c.count) && <UnitRow count={c.count} max={relationshipMax} tone={tone} />}
                        <span className={`tabular ${c.count === 0 ? "text-muted" : "text-ink"}`}>{shown(c.count)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {relationships.categories.some((c) => c.count > 0 && !hidden(c.count)) && (
                <div className="mt-6">
                  <UnitKey
                    items={[
                      { tone: "case", label: "partener sau fost partener" },
                      { tone: "other", label: "altă persoană" },
                      { tone: "unknown", label: NOT_KNOWN },
                    ]}
                  />
                </div>
              )}
            </StatSection>
          </div>

          <StatSection
            id="suplimentar"
            title="Ce se știa dinainte"
            className="mt-16 sm:mt-20"
            finding={(
              <p>
                Semnale care au apărut în presă după fiecare caz.
                {gridsDrawn && " Pătratele goale sunt cazurile despre care relatările nu spun nimic."}
              </p>
            )}
          >
            <div className="grid gap-x-16 gap-y-12 md:grid-cols-3 md:gap-x-10 lg:gap-x-16">
              {warningSigns.map(({ key, label, t, drawable }) => {
                const known = t.yes + t.no;
                return (
                  <div key={key}>
                    <h3 className="text-[1.0625rem] leading-snug font-medium text-ink">{label}</h3>
                    <p className="mt-1.5 mb-5 text-[0.9375rem] leading-relaxed text-ink-2">
                      {known === 0 ? (
                        "Nu se știe pentru niciun caz din selecție."
                      ) : (
                        <>
                          <Strong>{t.yes === 0 ? "Niciun „da”" : `Da în ${shown(t.yes)}`}</Strong> din {formatQuantity(known, CASE_NOUN)} cu informație
                          {shareNote(t.yes, known)}.{t.unknown > 0 && ` Nu se știe ${inCases(t.unknown)}.`}
                        </>
                      )}
                    </p>
                    {drawable && <CaseGrid value={t} />}
                  </div>
                );
              })}
            </div>
            {gridsDrawn && (
              <div className="mt-6">
                <UnitKey
                  items={[
                    { tone: "case", label: "da" },
                    { tone: "other", label: "nu" },
                    { tone: "unknown", label: NOT_KNOWN },
                  ]}
                />
              </div>
            )}
          </StatSection>
        </>
      )}

      <StatSection id="cum-citim" title="Cum citim cifrele" className="mt-16 sm:mt-20">
        <ul className="grid gap-x-16 gap-y-4 text-[0.9375rem] leading-relaxed text-ink-2 md:grid-cols-2">
          {NOTES.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="mt-7 flex flex-wrap gap-x-8 gap-y-2 text-[0.9375rem] text-ink">
          <Link href="/despre#metodologie" className="link-underline">
            Metodologia completă
          </Link>
          <Link href={archiveHref({ county, year: archiveYear })} className="link-underline">
            Cazurile din această selecție
          </Link>
        </p>

        <details className="group mt-10 border-t border-line pt-4">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-[0.9375rem] font-medium text-ink [&::-webkit-details-marker]:hidden">
            Vezi datele ca tabele
            <ChevronDown size={16} strokeWidth={1.75} aria-hidden className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-8 grid items-start gap-x-16 gap-y-12 md:grid-cols-2">
            <DataTable
              caption="Cazuri pe luni"
              headers={["Luna", ...calendar.map((y) => String(y.year))]}
              rows={ROMANIAN_MONTHS.map((name, i) => [
                name,
                ...calendar.map((y) => (y.months[i].available ? `${formatNumber(y.months[i].count)}${y.months[i].partial ? "*" : ""}` : "—")),
              ])}
              footer={[
                ["Total", ...calendar.map((y) => y.count)],
                ...(cutoffLabel ? [[`Până la ${cutoffLabel}`, ...calendar.map((y) => y.sameSpan)]] : []),
              ]}
            />
            <DataTable
              caption="Cazuri pe județe"
              headers={["Județ", "Cazuri"]}
              rows={ranking.filter((r) => r.count > 0).map((r) => [getCounty(r.code).name, r.count])}
            />
            <DataTable caption="Vârsta victimelor" headers={["Grupa", "Victime", "Din vârstele cunoscute"]} rows={distributionTable(ages, "under18")} />
            <DataTable caption="Relația autorului cu victima" headers={["Relația", "Cazuri", "Din relațiile cunoscute"]} rows={distributionTable(relationships)} />
            <DataTable caption="Mediul de rezidență" headers={["Mediul", "Cazuri", "Din cazurile cu informație"]} rows={distributionTable(areas)} />
            <DataTable
              caption="Alte informații"
              headers={["Informația", "Da", "Nu", "Nu se știe"]}
              rows={ADDITIONAL_INDICATORS.map((ind) => {
                const t = triStateCount(scoped, ind.value);
                return [ind.label, shown(t.yes), shown(t.no), formatNumber(t.unknown)];
              })}
            />
          </div>
          {hasPartialMonth && <p className="mt-6 text-[0.8125rem] text-muted">* Lună incompletă, până la {cutoffDay}.</p>}
        </details>
      </StatSection>
    </div>
  );
}

const NOTES = [
  "Cifrele cuprind doar cazurile documentate din surse publice, nu toate femicidele din România.",
  "Un incident este numărat o singură dată, oricâte articole îl relatează. Victimele sunt numărate separat de cazuri.",
  "Când data incidentului nu este cunoscută, cazul este trecut la data primei publicări și este marcat în arhivă.",
  "Ce nu apare în relatări rămâne „nu se știe” și nu este numărat ca „nu”. Procentele sunt calculate doar din cazurile cu informație.",
  "Numerele sunt mici: diferențele dintre ani sau județe pot fi întâmplătoare ori pot veni din felul în care relatează presa. Ele nu arată diferențe de risc.",
  "Un grup de una sau două persoane apare ca „1–\u20602” acolo unde cifra exactă ar putea duce la o persoană: mereu pentru minori și în datele unui singur județ.",
  "Rate la 100.000 de femei vor apărea abia după verificarea datelor oficiale ale Institutului Național de Statistică despre populația feminină pe județe.",
];
