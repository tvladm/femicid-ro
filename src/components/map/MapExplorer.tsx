"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Container } from "@/components/ui/Container";
import { CountrySwitch } from "@/components/ui/CountrySwitch";
import { COMPACT_LAYOUT_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { archiveHref } from "@/lib/archive/filters";
import type { PublicCase } from "@/lib/data/public-case";
import { CASE_NOUN, formatQuantity } from "@/lib/formatting/plural";
import { countyCountPhrase, nationalSummary, pendingSummary } from "@/lib/formatting/summary";
import { capitalize } from "@/lib/formatting/text";
import type { RegionCode } from "@/lib/geography/countries";
import { binsFor } from "@/lib/map/color-scale";
import { casesInCounty, coverageGapsFor, summarize } from "@/lib/statistics/aggregate";
import { parsePeriodKey, periodPhrase, type PeriodKey, type PeriodOption, type YearRange } from "@/lib/statistics/periods";
import type { CoverageGap } from "@/types/case";
import type { MapCountry } from "./country";
import { CountryMap } from "./CountryMap";
import { CountyBottomSheet } from "./CountyBottomSheet";
import { CountyPopover } from "./CountyPopover";
import { CountySelect } from "./CountySelect";
import { MapLegend } from "./MapLegend";
import { MapTooltip, type MapTooltipHandle } from "./MapTooltip";
import { PeriodSelector } from "./PeriodSelector";

const MAP_PAGES = { ro: "/", md: "/moldova" };

export interface MapExplorerProps {
  country: MapCountry;
  /** The country's cases; none means that collecting them has not started. */
  cases: PublicCase[];
  periodOptions: PeriodOption[];
  /** Period shown first. */
  initialPeriod: PeriodKey;
  currentYear: number;
  range: YearRange | null;
  coverageGaps: CoverageGap[];
}

interface Selection {
  code: RegionCode;
  anchor: Element;
  /** Where the county was chosen, so focus can go back there. */
  from: "map" | "list";
  /** Whether focus moves into the county window. */
  takeFocus: boolean;
}

/**
 * The homepage's first screen: country, title, summary sentence, period, county
 * list and the map with its legend. Choosing a county (on the map or in the
 * list) opens its cases. All numbers are derived from `cases` for the period.
 */
export function MapExplorer({ country, cases, periodOptions, initialPeriod, currentYear, range, coverageGaps }: MapExplorerProps) {
  const [periodKey, setPeriodKey] = useState<PeriodKey>(initialPeriod);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [hovered, setHovered] = useState<RegionCode | null>(null);
  const compact = useMediaQuery(COMPACT_LAYOUT_QUERY);
  const tooltipRef = useRef<MapTooltipHandle>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pathElements = useRef(new Map<RegionCode, SVGPathElement>());

  const period = useMemo(() => parsePeriodKey(periodKey) ?? { kind: "all" as const }, [periodKey]);
  const summary = useMemo(() => summarize(cases, period, country.key), [cases, period, country]);
  const counts = summary.byCounty;
  const noCoverage = useMemo(() => coverageGapsFor(coverageGaps, period, country.key), [coverageGaps, period, country]);
  const bins = binsFor(period, country.key);
  const pending = cases.length === 0;
  const sentence = pending
    ? pendingSummary(period, country.name)
    : nationalSummary(summary.total, period, currentYear, range, country.name);
  const phrase = periodPhrase(period, range);

  // Close any open window when the route is hidden by <Activity>.
  useLayoutEffect(() => () => setSelection(null), []);

  const regionOf = useCallback((code: RegionCode) => country.regions.find((r) => r.code === code)!, [country]);

  /** "4 cazuri documentate în 2026" */
  const countPhrase = useCallback(
    (code: RegionCode) => (pending ? "Niciun caz adăugat încă" : countyCountPhrase(counts[code] ?? 0, period, range)),
    [pending, counts, period, range],
  );

  const getLabel = useCallback(
    (code: RegionCode) => {
      const { name } = regionOf(code);
      if (noCoverage.has(code)) return `${name}: fără acoperire ${phrase}`;
      return `${name}: ${countPhrase(code).toLowerCase()}`;
    },
    [regionOf, noCoverage, phrase, countPhrase],
  );

  const registerElement = useCallback((code: RegionCode, el: SVGPathElement | null) => {
    if (el) pathElements.current.set(code, el);
    else pathElements.current.delete(code);
  }, []);

  const handleSelect = useCallback((code: RegionCode, element: SVGElement) => {
    const anchor = pathElements.current.get(code) ?? element;
    setSelection((current) => (current?.code === code ? null : { code, anchor, from: "map", takeFocus: true }));
  }, []);

  const handleHoverChange = useCallback((code: RegionCode | null, event?: PointerEvent<SVGElement>) => {
    setHovered(code);
    if (event) tooltipRef.current?.moveTo(event.clientX, event.clientY);
  }, []);

  const handlePointerMove = useCallback((event: PointerEvent<SVGElement>) => {
    if (event.pointerType === "mouse") tooltipRef.current?.moveTo(event.clientX, event.clientY);
  }, []);

  const handleListSelect = useCallback((code: RegionCode | null, browsing: boolean) => {
    const anchor = code && pathElements.current.get(code);
    setSelection(anchor ? { code, anchor, from: "list", takeFocus: !browsing } : null);
  }, []);

  const close = useCallback(() => {
    setSelection((current) => {
      // Return focus to where the county was chosen when focus was inside the
      // closing window (Escape, close button). Clicks elsewhere keep their own focus.
      const active = document.activeElement;
      const focusWasInWindow = !active || active === document.body || active.closest("[role=dialog]");
      if (current && focusWasInWindow) {
        const target = current.from === "list" ? listRef.current?.querySelector("select") : pathElements.current.get(current.code);
        requestAnimationFrame(() => target?.focus({ preventScroll: true }));
      }
      return null;
    });
  }, []);

  const county = selection ? regionOf(selection.code) : null;
  const windowProps = county && {
    county,
    cases: noCoverage.has(county.code) ? [] : casesInCounty(cases, county.code, period),
    summary: noCoverage.has(county.code)
      ? `Fără acoperire sistematică ${phrase}`
      : countPhrase(county.code),
    coverageNote: noCoverage.has(county.code)
      ? `${capitalize(country.noun.theOne)} nu a fost monitorizat sistematic în această perioadă.`
      : null,
    archiveHref: pending ? null : archiveHref({ county: county.code, year: period.kind === "year" ? period.year : null }),
  };

  const hoveredCounty = hovered && !selection ? regionOf(hovered) : null;

  return (
    <Container
      as="section"
      wide
      aria-labelledby={`harta-titlu-${country.key}`}
      className="grid pt-5 md:pt-7 lg:min-h-[min(100svh-var(--header-height),52rem)] lg:grid-cols-[23.4375rem_minmax(0,1fr)] lg:content-center lg:gap-x-14 lg:py-4 xl:gap-x-[6.25rem]"
    >
      {/* As tall for every country and period, so the years stay under the pointer. */}
      <div className="lg:min-h-[32rem] lg:self-center">
        <CountrySwitch page="Harta cazurilor" current={country.key} hrefs={MAP_PAGES} />
        <h1
          id={`harta-titlu-${country.key}`}
          className={`font-serif leading-[1.1] tracking-[-0.05em] ${country.titleClass}`}
        >
          <span className="block">{country.title[0]} </span>
          <span className="block">{country.title[1]}</span>
        </h1>
        <p
          className="mt-5.5 text-[1.0625rem] leading-[1.6] text-ink-2 md:mt-[1.375rem] md:text-[1.125rem] md:leading-7"
          aria-live="polite"
          aria-atomic="true"
        >
          {sentence.before}
          <strong className="font-bold whitespace-nowrap text-accent">{sentence.emphasis}</strong>
          {sentence.after}
        </p>
        <div className="mt-8">
          <PeriodSelector options={periodOptions} value={periodKey} onChange={setPeriodKey} />
        </div>
        <div ref={listRef} className="mt-[1.875rem] md:max-w-[23.4375rem]">
          <CountySelect
            label={country.text.choose}
            regions={country.regions}
            counts={pending ? null : counts}
            noCoverage={noCoverage}
            selected={selection?.code ?? null}
            onSelect={handleListSelect}
            onEnterWindow={() => document.querySelector<HTMLElement>("[role=dialog] h2")?.focus()}
          />
        </div>
        <p className="mt-3 text-[1rem] leading-[1.5625rem] text-ink-2 md:max-w-[23.4375rem]">
          {pending ? country.text.pending : country.text.hint}
        </p>
      </div>

      <div className="mt-9 min-w-0 lg:mt-0 lg:self-center">
        <a
          href={`#dupa-harta-${country.key}`}
          className="sr-only focus:not-sr-only focus:mb-3 focus:block focus:w-fit focus:rounded-full focus:bg-accent-dark focus:px-4 focus:py-2 focus:text-sm focus:text-white"
        >
          Sari peste hartă
        </a>
        {/* The map takes the column's width, but never more height than the first screen has. */}
        <div
          className={`mx-auto ${country.mapClass}`}
          style={{
            maxWidth: `max(${country.minWidth}, calc((${country.maxHeight}) * ${(country.width / country.height).toFixed(4)}))`,
          }}
        >
          <CountryMap
            country={country}
            counts={counts}
            bins={bins}
            noCoverage={noCoverage}
            selected={selection?.code ?? null}
            getLabel={getLabel}
            onSelect={handleSelect}
            onHoverChange={handleHoverChange}
            onPointerMove={handlePointerMove}
            registerElement={registerElement}
          />
        </div>
        <div id={`dupa-harta-${country.key}`} className="relative mt-6 lg:mt-8">
          <MapLegend id={country.key} bins={bins} showNoCoverage={noCoverage.size > 0} />
          {summary.unassigned > 0 && (
            // Beside the text it takes no room, so the map stays where it is when the year changes.
            <p className="mt-4 text-center text-[0.9375rem] leading-6 text-muted lg:absolute lg:inset-x-0 lg:top-full">
              {formatQuantity(summary.unassigned, CASE_NOUN)}{" "}
              {summary.unassigned === 1
                ? `nu are ${country.noun.theOne} identificat și nu apare`
                : `nu au ${country.noun.theOne} identificat și nu apar`}{" "}
              pe hartă.
            </p>
          )}
          {country.credit && (
            <p className="mt-5 text-center text-[0.8125rem] leading-5 text-muted lg:mt-6 lg:text-right">{country.credit}</p>
          )}
        </div>
      </div>

      <MapTooltip
        ref={tooltipRef}
        title={hoveredCounty?.name ?? null}
        detail={
          !hoveredCounty
            ? ""
            : noCoverage.has(hoveredCounty.code)
              ? `Fără acoperire ${phrase}`
              : countPhrase(hoveredCounty.code)
        }
      />

      {selection && windowProps && !compact && (
        <CountyPopover anchor={selection.anchor} takeFocus={selection.takeFocus} onClose={close} {...windowProps} />
      )}
      {selection && windowProps && compact && <CountyBottomSheet onClose={close} {...windowProps} />}
    </Container>
  );
}
