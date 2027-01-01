import { COUNTRIES, type CountryKey } from "@/lib/geography/countries";
import { parsePlace, writePlace, type Place } from "@/lib/geography/place";
import { parsePeriodKey, periodKey, type Period } from "./periods";

/**
 * Address of the statistics page. Keep the names stable: links are shared.
 *
 *   judet, raion or tara  the place (src/lib/geography/place.ts)
 *   an     year ("2025") or "toti"; left out for the country's default year
 *   vezi   "judete" (districts too) | "victime" | "autori"; left out for the months
 *
 * Invalid values are ignored, so a mistyped link still opens the page.
 */
const TABS = ["luni", "judete", "victime", "autori"] as const;

export type StatisticsTab = (typeof TABS)[number];

export function statisticsTabs(country: CountryKey): { key: StatisticsTab; label: string }[] {
  const labels: Record<StatisticsTab, string> = {
    luni: "Pe luni",
    judete: `Pe ${COUNTRIES[country].noun.many}`,
    victime: "Victime",
    autori: "Autori",
  };
  return TABS.map((key) => ({ key, label: labels[key] }));
}

/** One country, or one of its regions, in one period. */
export interface StatisticsView extends Place {
  period: Period;
  tab: StatisticsTab;
}

/** The year each country opens on. */
export type DefaultPeriods = Readonly<Record<CountryKey, Period>>;

const ALL_YEARS = "toti";

export function parseStatisticsParams(params: { get(name: string): string | null }, defaults: DefaultPeriods): StatisticsView {
  const place = parsePlace(params);
  const year = params.get("an")?.trim() ?? "";
  const tab = params.get("vezi")?.trim() ?? "";
  return {
    ...place,
    period: (year === ALL_YEARS ? { kind: "all" } : /^\d{4}$/.test(year) ? parsePeriodKey(year) : null) ?? defaults[place.country],
    tab: TABS.find((t) => t === tab) ?? "luni",
  };
}

/** Query string (without "?") with defaults left out. */
export function serializeStatisticsView(view: StatisticsView, defaults: DefaultPeriods): string {
  const p = new URLSearchParams();
  writePlace(p, view);
  if (periodKey(view.period) !== periodKey(defaults[view.country])) {
    p.set("an", view.period.kind === "all" ? ALL_YEARS : String(view.period.year));
  }
  if (view.tab !== "luni") p.set("vezi", view.tab);
  return p.toString();
}

export function statisticsHref(view: StatisticsView, defaults: DefaultPeriods): string {
  const query = serializeStatisticsView(view, defaults);
  return query ? `/statistici?${query}` : "/statistici";
}

/** The same page for the whole of another country; a year that was not chosen gives way to that country's own. */
export function inCountry(view: StatisticsView, country: CountryKey, defaults: DefaultPeriods): StatisticsView {
  const chosen = periodKey(view.period) !== periodKey(defaults[view.country]);
  return { ...view, country, county: null, period: chosen ? view.period : defaults[country] };
}
