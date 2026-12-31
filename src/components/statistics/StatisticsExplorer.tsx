"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { PillSelect } from "@/components/ui/PillSelect";
import { Segmented } from "@/components/ui/Segmented";
import { COUNTIES_BY_NAME, getCounty, type CountyCode } from "@/lib/geography/counties";
import { statisticsCsvRows, toCsv } from "@/lib/statistics/csv";
import { statisticsTitle } from "@/lib/statistics/findings";
import { buildPeriodOptions, defaultPeriod, parsePeriodKey, periodKey } from "@/lib/statistics/periods";
import { buildStatisticsReport, type StatisticsData } from "@/lib/statistics/report";
import { STATISTICS_TABS, parseStatisticsParams, serializeStatisticsView, type StatisticsTab, type StatisticsView } from "@/lib/statistics/url";
import { CountiesPanel } from "./CountiesPanel";
import { MonthsPanel } from "./MonthsPanel";
import { PerpetratorsPanel } from "./PerpetratorsPanel";
import { VictimsPanel } from "./VictimsPanel";

export interface StatisticsExplorerProps {
  data: StatisticsData;
  years: number[];
  currentYear: number;
  isDemo: boolean;
}

const PANEL_ID = "statistici-panou";
const tabId = (tab: StatisticsTab) => `statistici-fila-${tab}`;

/** The statistics page for one year and county, one question per tab. The address holds the choices. */
export function StatisticsExplorer({ data, years, currentYear, isDemo }: StatisticsExplorerProps) {
  const searchParams = useSearchParams();
  const initial = useMemo(() => defaultPeriod(years, currentYear), [years, currentYear]);
  const options = useMemo(() => buildPeriodOptions(years, currentYear), [years, currentYear]);
  const view = useMemo(() => parseStatisticsParams(searchParams, initial), [searchParams, initial]);
  const { period, county, tab } = view;
  const report = useMemo(() => buildStatisticsReport(data, period, county), [data, period, county]);
  const title = statisticsTitle(report.overview.incidents, county, period, data.range);

  const update = useCallback(
    (change: Partial<StatisticsView>) => {
      const current = parseStatisticsParams(new URLSearchParams(window.location.search), initial);
      const query = serializeStatisticsView({ ...current, ...change }, initial);
      const url = query ? `?${query}` : window.location.pathname;
      // Changing the tab does not add a step to the browser's Back button.
      if (change.tab) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    },
    [initial],
  );

  const download = () => {
    const blob = new Blob([toCsv(statisticsCsvRows(report, { range: data.range, cutoff: data.cutoff, isDemo }))], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const suffix = [period.kind === "year" ? period.year : "toate", county && getCounty(county).slug].filter(Boolean).join("-");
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
      <div className="flex flex-col justify-between gap-x-10 gap-y-3 md:flex-row md:items-end">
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
            aria-label="Județ"
            text={county ? getCounty(county).name : "România"}
            value={county ?? ""}
            onChange={(e) => update({ county: (e.target.value || null) as CountyCode | null })}
          >
            <option value="">Toată România</option>
            {COUNTIES_BY_NAME.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </PillSelect>
          <PillSelect
            look="plain"
            aria-label="An"
            text={options.find((o) => o.key === periodKey(period))?.label ?? periodKey(period)}
            value={periodKey(period)}
            onChange={(e) => update({ period: parsePeriodKey(e.target.value) ?? initial })}
          >
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </PillSelect>
        </div>
      </div>

      <div className="mt-8 md:mt-[3.75rem]">
        <Segmented kind="tabs" label="Statistici" items={STATISTICS_TABS} value={tab} onChange={(key) => update({ tab: key })} tabId={tabId} panelId={PANEL_ID} />
      </div>

      <div id={PANEL_ID} role="tabpanel" aria-labelledby={tabId(tab)} className="mt-9 md:mt-11">
        {tab === "judete" ? (
          <CountiesPanel key={tab} report={report} onDownload={download} />
        ) : tab === "luni" || empty ? (
          <MonthsPanel key="luni" report={report} currentYear={currentYear} cutoff={data.cutoff} onDownload={download} />
        ) : tab === "victime" ? (
          <VictimsPanel key={tab} report={report} onDownload={download} />
        ) : (
          <PerpetratorsPanel key={tab} report={report} onDownload={download} />
        )}
      </div>
    </>
  );
}
