"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { CountrySwitch } from "@/components/ui/CountrySwitch";
import { PillSelect } from "@/components/ui/PillSelect";
import { Segmented } from "@/components/ui/Segmented";
import type { PublicCase } from "@/lib/data/public-case";
import { capitalize } from "@/lib/formatting/text";
import { COUNTRIES, getRegion, type RegionCode } from "@/lib/geography/countries";
import { casesOfCountry } from "@/lib/statistics/aggregate";
import { statisticsCsvRows, toCsv } from "@/lib/statistics/csv";
import { statisticsTitle } from "@/lib/statistics/findings";
import { buildPeriodOptions, defaultPeriod, parsePeriodKey, periodKey } from "@/lib/statistics/periods";
import { buildStatisticsReport, type StatisticsData } from "@/lib/statistics/report";
import {
  inCountry,
  parseStatisticsParams,
  statisticsHref,
  statisticsTabs,
  type StatisticsTab,
  type StatisticsView,
} from "@/lib/statistics/url";
import { CountiesPanel } from "./CountiesPanel";
import { MonthsPanel } from "./MonthsPanel";
import { PerpetratorsPanel } from "./PerpetratorsPanel";
import { VictimsPanel } from "./VictimsPanel";

export interface StatisticsExplorerProps extends Pick<StatisticsData, "coverageStart" | "coverageGaps" | "cutoff"> {
  /** Of every country. */
  cases: PublicCase[];
  currentYear: number;
  isDemo: boolean;
}

const PANEL_ID = "statistici-panou";
const tabId = (tab: StatisticsTab) => `statistici-fila-${tab}`;

/** The statistics page for one country, or one of its regions, and one year; one question per tab. The address holds the choices. */
export function StatisticsExplorer({ cases, coverageStart, coverageGaps, cutoff, currentYear, isDemo }: StatisticsExplorerProps) {
  const searchParams = useSearchParams();
  const countries = useMemo(() => ({ ro: casesOfCountry(cases, "ro"), md: casesOfCountry(cases, "md") }), [cases]);
  const defaults = useMemo(
    () => ({ ro: defaultPeriod(countries.ro.years, currentYear), md: defaultPeriod(countries.md.years, currentYear) }),
    [countries, currentYear],
  );
  const view = useMemo(() => parseStatisticsParams(searchParams, defaults), [searchParams, defaults]);
  const { country, county, period, tab } = view;
  const { years, range } = countries[country];
  const { noun, regions, name: countryName } = COUNTRIES[country];
  const options = useMemo(() => buildPeriodOptions(years, currentYear), [years, currentYear]);
  const report = useMemo(
    () => buildStatisticsReport({ country, ...countries[country], coverageStart, coverageGaps, cutoff }, period, county),
    [countries, country, coverageStart, coverageGaps, cutoff, period, county],
  );
  const title = statisticsTitle(report.overview.incidents, county, period, range);

  const update = useCallback(
    (change: Partial<StatisticsView>) => {
      const current = parseStatisticsParams(new URLSearchParams(window.location.search), defaults);
      const url = statisticsHref({ ...current, ...change }, defaults);
      // Changing the tab does not add a step to the browser's Back button.
      if (change.tab && !change.country) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    },
    [defaults],
  );

  const download = () => {
    const blob = new Blob([toCsv(statisticsCsvRows(report, { range, cutoff, isDemo }))], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const suffix = [country === "md" && "moldova", period.kind === "year" ? period.year : "toate", county && getRegion(county).slug]
      .filter(Boolean)
      .join("-");
    a.href = url;
    a.download = `femicid-ro-statistici-${suffix}${isDemo ? "-demonstrativ" : ""}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const empty = report.overview.incidents === 0;

  return (
    <>
      <CountrySwitch
        current={country}
        hrefs={{ ro: statisticsHref(inCountry(view, "ro", defaults), defaults), md: statisticsHref(inCountry(view, "md", defaults), defaults) }}
        onChange={(next) => update(inCountry(view, next, defaults))}
      />
      <div className="mt-6 flex flex-col justify-between gap-x-10 gap-y-3 md:mt-8 md:flex-row md:items-end">
        <h1 className="title-page min-w-0" aria-live="polite" aria-atomic="true">
          <span className="inline-block">{title.quantity}</span>
          {title.place && (
            <>
              {" "}
              <span className="inline-block">{title.place}</span>
            </>
          )}
          {title.years && (
            <>
              {" "}
              <span className="inline-block">
                în <span className="text-accent">{title.years}</span>
              </span>
            </>
          )}
        </h1>
        <div className="flex shrink-0 gap-x-[2.4375rem] md:mb-2">
          <PillSelect
            look="plain"
            aria-label={capitalize(noun.one)}
            text={county ? getRegion(county).name : `Toate ${noun.theMany}`}
            value={county ?? ""}
            onChange={(e) => update({ county: (e.target.value || null) as RegionCode | null })}
          >
            <option value="">Toate {noun.theMany}</option>
            {regions.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </PillSelect>
          <PillSelect
            look="plain"
            aria-label="An"
            text={options.find((o) => o.key === periodKey(period))?.label ?? periodKey(period)}
            value={periodKey(period)}
            onChange={(e) => update({ period: parsePeriodKey(e.target.value) ?? defaults[country] })}
          >
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </PillSelect>
        </div>
      </div>

      {range ? (
        <>
          <div className="mt-8 md:mt-[3.25rem]">
            <Segmented
              kind="tabs"
              label="Statistici"
              items={statisticsTabs(country)}
              value={tab}
              onChange={(key) => update({ tab: key })}
              tabId={tabId}
              panelId={PANEL_ID}
            />
          </div>
          <div id={PANEL_ID} role="tabpanel" aria-labelledby={tabId(tab)} className="mt-9 md:mt-11">
            {tab === "judete" ? (
              <CountiesPanel key={tab} report={report} onDownload={download} />
            ) : tab === "luni" || empty ? (
              <MonthsPanel key="luni" report={report} currentYear={currentYear} cutoff={cutoff} onDownload={download} />
            ) : tab === "victime" ? (
              <VictimsPanel key={tab} report={report} onDownload={download} />
            ) : (
              <PerpetratorsPanel key={tab} report={report} onDownload={download} />
            )}
          </div>
        </>
      ) : (
        <p className="mt-6 max-w-[40rem] text-[1.0625rem] leading-7 text-ink-2 md:text-[1.125rem]">
          Abia începem să adunăm cazurile din {countryName}. Statisticile vor apărea aici odată cu primele cazuri. Absența cazurilor
          documentate nu înseamnă că astfel de incidente nu au avut loc.
        </p>
      )}
    </>
  );
}
