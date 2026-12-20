"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { ChevronDown, Download } from "lucide-react";
import { PeriodSelector } from "@/components/map/PeriodSelector";
import { archiveHref } from "@/lib/archive/filters";
import { UNKNOWN_LABEL } from "@/lib/classification/categories";
import type { PublicCase } from "@/lib/data/public-case";
import { ROMANIAN_MONTHS, formatRomanianDate } from "@/lib/formatting/dates";
import { CASE_NOUN, VICTIM_NOUN, formatNumber, formatQuantity, quantityNoun } from "@/lib/formatting/plural";
import { COUNTIES_BY_NAME, getCounty, getCountyBySlug, type CountyCode } from "@/lib/geography/counties";
import { MONTH_ABBREVIATIONS, formatDecimal } from "@/lib/statistics/chart";
import { toCsv, type CsvRow } from "@/lib/statistics/csv";
import { buildPeriodOptions, parsePeriodKey, periodKey, type Period, type PeriodKey, type YearRange } from "@/lib/statistics/periods";
import {
  ADDITIONAL_INDICATORS,
  ageDistribution,
  areaDistribution,
  casesWithoutMonth,
  compareWithPreviousYear,
  countyRanking,
  coveredMonths,
  cumulativeByMonth,
  equivalentPeriodCounts,
  filterScope,
  isSuppressed,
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
import { ColumnChart, type Column } from "./ColumnChart";
import { CumulativeChart } from "./CumulativeChart";
import { BarList, ChartBlock, StatSection, TableView, TriStateLegend, TriStateRow, type BarRow } from "./StatParts";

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

/** "12-15" → "1 ianuarie – 15 decembrie". */
function spanLabel(monthDay: string): string {
  const [m, d] = monthDay.split("-").map(Number);
  return `1 ianuarie – ${d} ${ROMANIAN_MONTHS[m - 1]}`;
}

function percentText(count: number, denominator: number): string {
  const p = share(count, denominator);
  return p === null ? "—" : `${p}%`;
}

export function StatisticsExplorer({
  cases,
  years,
  range,
  currentYear,
  coverageStart,
  coverageGaps,
  cutoff,
  isDemo,
}: StatisticsExplorerProps) {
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
  const months = useMemo(() => coveredMonths(period, coverageStart, cutoff), [period, coverageStart, cutoff]);
  const ov = overview(scoped, months.length);
  const comparison = compareWithPreviousYear(cases, scope, range, cutoff);

  const displayMonths =
    period.kind === "year" ? monthsBetween(`${period.year}-01`, `${period.year}-12`) : months;
  const monthly = monthlySeries(scoped, months, cutoff, displayMonths);
  const undatedMonth = casesWithoutMonth(scoped);
  const yearly = yearlySeries(cases, county, range, cutoff);
  const chartYears = yearly.map((y) => y.year);
  const equivalent = equivalentPeriodCounts(cases, county, chartYears, cutoff);
  const cumulative = cumulativeByMonth(cases, county, chartYears, cutoff);
  const emphasisYear = period.kind === "year" ? period.year : (chartYears.at(-1) ?? currentYear);
  const partialYear = yearly.find((y) => y.partial);

  const rankingScope = useMemo(() => filterScope(cases, { period, county: null }), [cases, period]);
  const ranking = countyRanking(rankingScope);
  const withCases = ranking.filter((r) => r.count > 0);
  const withoutCases = ranking.filter((r) => r.count === 0);
  const gapCounties = period.kind === "year" ? (coverageGaps.find((g) => g.year === period.year)?.countyCodes ?? []) : [];

  const ages = ageDistribution(scoped);
  const relationships = relationshipDistribution(scoped);
  const areas = areaDistribution(scoped);
  const intimate = triStateCount(scoped, ADDITIONAL_INDICATORS[0].value);

  /** Count as displayed, with small-group suppression applied. */
  const shown = (count: number, minorGroup = false) =>
    isSuppressed(count, { minorGroup, narrowScope: narrow }) ? "1–2" : formatNumber(count);
  const suppressedCsv = (count: number, minorGroup = false) =>
    isSuppressed(count, { minorGroup, narrowScope: narrow }) ? "<3" : count;

  const distributionRows = <K extends string>(d: Distribution<K>, minorKey?: K): BarRow[] =>
    d.categories.map((c) => {
      const suppressed = isSuppressed(c.count, { minorGroup: c.key === minorKey, narrowScope: narrow });
      return {
        key: c.key,
        label: c.label,
        value: suppressed ? null : c.count,
        display: shown(c.count, c.key === minorKey),
        tone: c.key === "unknown" ? "unknown" : "accent",
      };
    });

  const distributionTable = <K extends string>(d: Distribution<K>, minorKey?: K) =>
    d.categories.map((c) => {
      const suppressed = isSuppressed(c.count, { minorGroup: c.key === minorKey, narrowScope: narrow });
      return [
        c.label,
        shown(c.count, c.key === minorKey),
        c.key === "unknown" || suppressed ? "—" : percentText(c.count, d.known),
      ];
    });

  const periodText =
    period.kind === "year"
      ? `${period.year}${period.year === Number(cutoff.slice(0, 4)) && cutoff.slice(5) < "12-31" ? ` (până la ${formatRomanianDate(cutoff)})` : ""}`
      : range
        ? `${range.first} – ${formatRomanianDate(cutoff)}`
        : "toată perioada";
  const scopeText = `${periodText}, ${county ? getCounty(county).locative : "toate județele"}`;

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
      ...monthly.filter((m) => m.available).map((m) => ({ section: "pe_luni", category: m.key, value: m.count, note: m.partial ? "lună incompletă" : "" })),
      ...yearly.map((y) => ({ section: "pe_ani", category: String(y.year), value: y.count, note: y.partial ? `an incomplet, până la ${cutoff}` : "" })),
      ...equivalent.counts.map((e) => ({ section: "perioade_echivalente", category: String(e.year), value: e.count, note: spanLabel(equivalent.throughMonthDay) })),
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

  const monthColumns: Column[] = monthly.map((m) => ({
    key: m.key,
    label: `${ROMANIAN_MONTHS[m.month - 1]} ${m.year}`,
    tick: period.kind === "year" ? MONTH_ABBREVIATIONS[m.month - 1] : m.month === 1 ? String(m.year) : null,
    value: m.available ? m.count : null,
    partial: m.partial,
    valueText: formatQuantity(m.count, CASE_NOUN),
    note: m.partial ? "Lună incompletă" : undefined,
  }));

  const yearColumns: Column[] = yearly.map((y) => ({
    key: String(y.year),
    label: String(y.year),
    tick: y.partial ? `${y.year}*` : String(y.year),
    value: y.count,
    partial: y.partial,
    valueText: formatQuantity(y.count, CASE_NOUN),
    note: y.partial ? `An incomplet, date până la ${formatRomanianDate(cutoff)}` : undefined,
  }));

  return (
    <div>
      {/* Filters: one row above everything they scope. */}
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4 border-b border-line pb-5">
        <div>
          <p className="mb-2 text-[0.875rem] font-medium text-ink" aria-hidden>
            Perioada
          </p>
          <PeriodSelector
            options={periodOptions}
            value={periodKey(period)}
            onChange={(key: PeriodKey) => setScope({ period: parsePeriodKey(key) ?? { kind: "all" } })}
            label="Perioada analizată"
          />
        </div>
        <div>
          <label htmlFor="statistici-judet" className="mb-2 block text-[0.875rem] font-medium text-ink">
            Județ
          </label>
          <div className="relative">
            <select
              id="statistici-judet"
              value={county ?? ""}
              onChange={(e) => setScope({ county: (e.target.value || null) as CountyCode | null })}
              className="h-10 w-56 appearance-none rounded-sm border border-line-strong bg-surface pr-9 pl-3 text-[0.9375rem] text-ink hover:border-ink-2"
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
        </div>
        <button
          type="button"
          onClick={downloadCsv}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-line-strong bg-surface px-3.5 text-[0.9375rem] text-ink hover:border-ink-2 sm:ml-auto"
        >
          <Download size={16} strokeWidth={1.75} aria-hidden />
          Descarcă datele (CSV)
        </button>
      </div>
      <p className="mt-3 text-[0.875rem] text-ink-2" aria-live="polite">
        Date pentru {scopeText}.
      </p>

      {/* A — Overview */}
      <section aria-labelledby="prezentare" className="pt-10 pb-12">
        <h2 id="prezentare" className="sr-only">
          Prezentare generală
        </h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4 lg:divide-x lg:divide-line">
          <Figure label="Incidente documentate" value={formatNumber(ov.incidents)} note="un caz pentru fiecare incident, indiferent de numărul articolelor" />
          <Figure
            label="Victime documentate"
            value={formatNumber(ov.victims)}
            note={
              ov.incidentsWithUnknownVictimCount > 0
                ? `în ${formatQuantity(ov.incidentsWithUnknownVictimCount, { one: "incident", many: "incidente" })} numărul victimelor nu este cunoscut`
                : `${quantityNoun(ov.victims, VICTIM_NOUN)} în incidentele documentate`
            }
          />
          <Figure
            label="Medie lunară"
            value={ov.averagePerMonth === null ? "—" : formatDecimal(ov.averagePerMonth)}
            note={`incidente pe lună, calculată pe ${formatQuantity(ov.months, { one: "lună", many: "luni" })}`}
          />
          {county ? (
            <Figure label="Județ" value={getCounty(county).name} note={`${formatQuantity(ov.incidents, CASE_NOUN)} în perioada selectată`} small />
          ) : (
            <Figure
              label="Județe cu cazuri documentate"
              value={`${ov.countiesWithCases}`}
              note={`din 42${ov.unassigned > 0 ? `; ${formatQuantity(ov.unassigned, CASE_NOUN)} fără județ identificat` : ""}`}
            />
          )}
        </dl>
        <div className="mt-8 max-w-[46rem] border-l-2 border-line-strong pl-4 text-[0.9375rem] leading-relaxed text-ink-2">
          {comparison ? (
            <p>
              În perioada {spanLabel(comparison.throughMonthDay)} {comparison.year} au fost documentate{" "}
              <strong className="font-medium text-ink">{formatQuantity(comparison.current, CASE_NOUN)}</strong>, față de{" "}
              <strong className="font-medium text-ink">{formatNumber(comparison.previous)}</strong> în aceeași perioadă din {comparison.previousYear}.
              Diferențele mici de la un an la altul pot reflecta variații întâmplătoare sau schimbări în relatarea presei, nu neapărat o
              tendință.
              {coverageGaps.some((g) => g.year === comparison.previousYear || g.year === comparison.year) &&
                " Acoperirea monitorizării nu a fost completă în toți anii comparați."}
            </p>
          ) : (
            <p>
              {period.kind === "all"
                ? "Pentru o comparație între perioade echivalente, selectează un an."
                : "Nu există un an anterior monitorizat cu care această perioadă să poată fi comparată."}
            </p>
          )}
        </div>
      </section>

      {/* B — Evolution */}
      <StatSection
        id="evolutie"
        title="Evoluție în timp"
        intro="Cazurile sunt atribuite lunii și anului incidentului; când data incidentului nu este cunoscută, se folosește data primei publicări, iar cazul este marcat ca atare în arhivă."
      >
        <div className="space-y-14">
          <ChartBlock
            title="Cazuri documentate pe luni"
            note={
              <>
                {monthly.some((m) => !m.available) && "Lunile fără coloană nu au încă date. "}
                {monthly.some((m) => m.partial && m.count > 0) && "Coloana mai deschisă marchează luna în curs, incompletă. "}
                {undatedMonth > 0 && `${formatQuantity(undatedMonth, CASE_NOUN)} cu data cunoscută doar la nivel de an nu apar în acest grafic.`}
              </>
            }
          >
            <ColumnChart columns={monthColumns} label={`Cazuri documentate pe luni, ${scopeText}`} />
            <TableView
              caption="Cazuri documentate pe luni"
              headers={["Luna", "Cazuri"]}
              rows={monthly.map((m) => [
                `${ROMANIAN_MONTHS[m.month - 1]} ${m.year}${m.partial ? " (incompletă)" : ""}`,
                m.available ? m.count : "date indisponibile",
              ])}
            />
          </ChartBlock>

          <div className="grid gap-14 lg:grid-cols-2 lg:gap-16">
            <ChartBlock
              title="Cazuri documentate pe ani"
              note={partialYear ? `* ${partialYear.year} este un an incomplet (date până la ${formatRomanianDate(cutoff)}); nu îl compara direct cu anii compleți.` : undefined}
            >
              <ColumnChart columns={yearColumns} label={`Cazuri documentate pe ani, ${county ? getCounty(county).name : "toate județele"}`} height={220} />
              <TableView
                caption="Cazuri documentate pe ani"
                headers={["Anul", "Cazuri"]}
                rows={yearly.map((y) => [`${y.year}${y.partial ? " (incomplet)" : ""}`, y.count])}
              />
            </ChartBlock>
            <ChartBlock
              title="Comparație între perioade echivalente"
              note={`Cazuri din intervalul ${spanLabel(equivalent.throughMonthDay)} al fiecărui an, pentru o comparație corectă cu anul în curs.`}
            >
              <BarList
                label="Cazuri în perioade echivalente"
                labelWidth="4rem"
                rows={equivalent.counts.map((e) => ({
                  key: String(e.year),
                  label: String(e.year),
                  value: e.count,
                  display: formatNumber(e.count),
                  tone: e.year === emphasisYear ? "accent" : "context",
                }))}
              />
              <TableView
                caption="Cazuri în perioade echivalente"
                headers={["Anul", `Cazuri (${spanLabel(equivalent.throughMonthDay)})`]}
                rows={equivalent.counts.map((e) => [String(e.year), e.count])}
              />
            </ChartBlock>
          </div>

          <ChartBlock
            title="Evoluție cumulată în fiecare an"
            note="Totalul cazurilor documentate de la începutul anului până la sfârșitul fiecărei luni."
          >
            <CumulativeChart series={cumulative} emphasisYear={emphasisYear} label="Evoluția cumulată a cazurilor documentate, pe ani" />
            <TableView
              caption="Evoluție cumulată"
              headers={["Luna", ...cumulative.map((c) => String(c.year))]}
              rows={ROMANIAN_MONTHS.map((m, i) => [m, ...cumulative.map((c) => c.values[i] ?? "—")])}
            />
          </ChartBlock>
        </div>
      </StatSection>

      {/* C — Geography */}
      <StatSection
        id="geografie"
        title="Distribuție geografică"
        intro={
          <p>
            Numărul de cazuri documentate în fiecare județ, {period.kind === "year" ? `în ${period.year}` : "în toată perioada"}. Diferențele
            mici între județe nu indică diferențe reale de risc: numerele sunt mici și depind de acoperirea presei locale.
          </p>
        }
      >
        <ChartBlock title="Județe ordonate după numărul de cazuri" note={county ? `${getCounty(county).name} este evidențiat.` : undefined}>
          <div className="grid gap-x-16 gap-y-1.5 xl:grid-cols-2">
            {[withCases.slice(0, Math.ceil(withCases.length / 2)), withCases.slice(Math.ceil(withCases.length / 2))].map((part, i) => (
              <BarList
                key={i}
                label={i === 0 ? "Județe ordonate după numărul de cazuri" : "Județe ordonate după numărul de cazuri (continuare)"}
                labelWidth="9.5rem"
                max={withCases[0]?.count ?? 1}
                rows={part.map((r) => ({
                  key: r.code,
                  label: getCounty(r.code).name,
                  value: r.count,
                  display: formatNumber(r.count),
                  tone: county && r.code !== county ? "context" : "accent",
                }))}
              />
            ))}
          </div>
          {withoutCases.length > 0 && (
            <p className="mt-5 text-[0.875rem] leading-relaxed text-ink-2">
              <span className="text-ink">Fără cazuri documentate:</span>{" "}
              {withoutCases
                .map((r) => `${getCounty(r.code).name}${gapCounties.includes(r.code) ? " (fără monitorizare sistematică)" : ""}`)
                .join(", ")}
              .
            </p>
          )}
          <TableView
            caption="Cazuri documentate pe județe"
            headers={["Județ", "Cazuri"]}
            rows={ranking.map((r) => [getCounty(r.code).name, r.count])}
          />
        </ChartBlock>

        <div className="mt-12 max-w-[46rem] border-t border-line pt-6">
          <h3 className="text-[1rem] font-medium text-ink">Rate raportate la populație</h3>
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2">
            Ratele la 100.000 de femei vor fi publicate doar după verificarea datelor oficiale ale Institutului Național de Statistică
            privind populația feminină pe județe, cu anul de referință și metoda de calcul indicate explicit. Până atunci, pe această
            pagină nu este afișată nicio rată, pentru a nu prezenta clasamente instabile ca diferențe reale de risc.
          </p>
        </div>
      </StatSection>

      {/* D — Age */}
      <StatSection
        id="varsta"
        title="Vârsta victimelor"
        intro={
          <p>
            Numărate pe victime, nu pe incidente. Vârsta este cunoscută pentru {formatNumber(ages.known)} din{" "}
            {formatQuantity(ages.total, VICTIM_NOUN)} documentate ({percentText(ages.known, ages.total)}); procentele din tabel sunt
            calculate din victimele cu vârstă cunoscută.
            {ov.incidentsWithUnknownVictimCount === 1 && " Nu este inclus un incident în care numărul victimelor nu este cunoscut."}
            {ov.incidentsWithUnknownVictimCount > 1 &&
              ` Nu sunt incluse ${formatQuantity(ov.incidentsWithUnknownVictimCount, { one: "incident", many: "incidente" })} în care numărul victimelor nu este cunoscut.`}
          </p>
        }
      >
        <BarList label="Victime pe grupe de vârstă" labelWidth="11.5rem" rows={distributionRows(ages, "under18")} />
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-muted">
          Pentru protecția datelor, grupele foarte mici sunt afișate ca „1–2”{narrow ? "" : " (întotdeauna în cazul minorilor)"}.
        </p>
        <TableView caption="Victime pe grupe de vârstă" headers={["Grupa de vârstă", "Victime", "Din vârstele cunoscute"]} rows={distributionTable(ages, "under18")} />
      </StatSection>

      {/* E — Relationship */}
      <StatSection
        id="relatie"
        title="Relația cu autorul"
        intro={
          <p>
            Numărată pe incidente. Relația este cunoscută în {formatNumber(relationships.known)} din{" "}
            {formatQuantity(relationships.total, { one: "incident", many: "incidente" })}.
            {intimate.yes + intimate.no > 0 && (
              <>
                {" "}
                În {shown(intimate.yes)} dintre acestea ({percentText(intimate.yes, intimate.yes + intimate.no)}), autorul era partenerul actual sau
                un fost partener al victimei.
              </>
            )}
          </p>
        }
      >
        <BarList label="Incidente după relația cu autorul" labelWidth="15rem" rows={distributionRows(relationships)} />
        <TableView
          caption="Incidente după relația cu autorul"
          headers={["Relația", "Incidente", "Din relațiile cunoscute"]}
          rows={distributionTable(relationships)}
        />
      </StatSection>

      {/* F — Additional information */}
      <StatSection
        id="suplimentar"
        title="Informații suplimentare"
        intro="Aceste informații apar doar în unele relatări. Când lipsesc, cazul este numărat la „informație indisponibilă”, niciodată ca răspuns negativ. Procentele sunt calculate doar din cazurile în care informația este disponibilă."
      >
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16">
          <ChartBlock title="Mediul de rezidență" note={`Cunoscut în ${formatNumber(areas.known)} din ${formatQuantity(areas.total, CASE_NOUN)}.`}>
            <BarList label="Incidente după mediul de rezidență" labelWidth="11rem" rows={distributionRows(areas)} />
            <TableView caption="Incidente după mediul de rezidență" headers={["Mediu", "Incidente", "Din cazurile cu informație"]} rows={distributionTable(areas)} />
          </ChartBlock>
          <div>
            <TriStateLegend />
            <div className="mt-4">
              {ADDITIONAL_INDICATORS.map((ind) => {
                const t = triStateCount(scoped, ind.value);
                const known = t.yes + t.no;
                return (
                  <TriStateRow
                    key={ind.key}
                    label={ind.label}
                    yes={t.yes}
                    no={t.no}
                    unknown={t.unknown}
                    display={{ yes: shown(t.yes), no: shown(t.no), unknown: formatNumber(t.unknown) }}
                    summary={
                      known > 0
                        ? `Da în ${percentText(t.yes, known)} din cele ${formatQuantity(known, CASE_NOUN)} cu informație disponibilă. Informația lipsește pentru ${formatQuantity(t.unknown, CASE_NOUN)}.`
                        : `${UNKNOWN_LABEL} pentru toate cazurile din selecție.`
                    }
                  />
                );
              })}
            </div>
          </div>
        </div>
      </StatSection>

      <section aria-labelledby="cum-citim" className="mt-6 border-t border-line pt-10">
        <h2 id="cum-citim" className="font-serif text-[1.5rem] font-normal text-ink">
          Cum citim aceste cifre
        </h2>
        <ul className="mt-4 max-w-[46rem] space-y-2.5 text-[0.9375rem] leading-relaxed text-ink-2">
          {[
            "Cifrele includ doar cazurile documentate din surse publice și verificate. Ele nu reprezintă numărul total al femicidelor din România.",
            "Un incident este numărat o singură dată, indiferent de câte articole l-au relatat. Victimele sunt numărate separat de incidente.",
            "Informațiile nepublicate nu sunt deduse și nu sunt tratate ca răspuns negativ.",
            "Anul în curs este incomplet; comparațiile cu anii anteriori folosesc aceeași perioadă calendaristică.",
            "Numerele mici variază mult de la un an la altul și de la un județ la altul. Ele nu permit concluzii despre diferențe de risc.",
          ].map((t) => (
            <li key={t} className="flex gap-3">
              <span aria-hidden className="mt-[0.7em] h-px w-3 shrink-0 bg-line-strong" />
              <span>{t}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-[0.9375rem]">
          <Link href="/despre#metodologie" className="font-medium text-burgundy underline-offset-4 hover:text-burgundy-dark hover:underline">
            Citește metodologia completă
          </Link>
          <span className="text-muted"> · </span>
          <Link
            href={archiveHref({ county, year: period.kind === "year" ? period.year : null })}
            className="font-medium text-burgundy underline-offset-4 hover:text-burgundy-dark hover:underline"
          >
            Vezi cazurile din această selecție
          </Link>
        </p>
      </section>
    </div>
  );
}

function Figure({ label, value, note, small = false }: { label: string; value: string; note: string; small?: boolean }) {
  return (
    <div className="lg:px-8 lg:first:pl-0">
      <dt className="text-[0.875rem] text-ink-2">{label}</dt>
      <dd className={`mt-2 font-medium tracking-[-0.02em] text-ink ${small ? "text-[1.75rem] leading-[1.15]" : "text-[2.5rem] leading-none"}`}>{value}</dd>
      <dd className="mt-2 text-[0.8125rem] leading-snug text-muted">{note}</dd>
    </div>
  );
}
