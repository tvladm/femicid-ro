import { getCounty, getCountyBySlug, type CountyCode } from "@/lib/geography/counties";
import { parsePeriodKey, periodKey, type Period } from "./periods";

/**
 * Address of the statistics page. Keep the names stable: links are shared.
 *
 *   judet  county slug ("cluj")
 *   an     year ("2025") or "toti"; left out for the default year
 *   vezi   "judete" | "victime" | "autori"; left out for the months
 *
 * Invalid values are ignored, so a mistyped link still opens the page.
 */
export const STATISTICS_TABS = [
  { key: "luni", label: "Pe luni" },
  { key: "judete", label: "Pe județe" },
  { key: "victime", label: "Victime" },
  { key: "autori", label: "Autori" },
] as const;

export type StatisticsTab = (typeof STATISTICS_TABS)[number]["key"];

export interface StatisticsView {
  period: Period;
  county: CountyCode | null;
  tab: StatisticsTab;
}

const ALL_YEARS = "toti";

export function parseStatisticsParams(params: { get(name: string): string | null }, defaultPeriod: Period): StatisticsView {
  const year = params.get("an")?.trim() ?? "";
  const tab = params.get("vezi")?.trim() ?? "";
  return {
    period: (year === ALL_YEARS ? { kind: "all" } : /^\d{4}$/.test(year) ? parsePeriodKey(year) : null) ?? defaultPeriod,
    county: getCountyBySlug(params.get("judet")?.trim() ?? "")?.code ?? null,
    tab: STATISTICS_TABS.find((t) => t.key === tab)?.key ?? "luni",
  };
}

/** Query string (without "?") with defaults left out. */
export function serializeStatisticsView(view: StatisticsView, defaultPeriod: Period): string {
  const p = new URLSearchParams();
  if (view.county) p.set("judet", getCounty(view.county).slug);
  if (periodKey(view.period) !== periodKey(defaultPeriod)) {
    p.set("an", view.period.kind === "all" ? ALL_YEARS : String(view.period.year));
  }
  if (view.tab !== "luni") p.set("vezi", view.tab);
  return p.toString();
}
