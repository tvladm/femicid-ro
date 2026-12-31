"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Container } from "@/components/ui/Container";
import { COMPACT_LAYOUT_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { archiveHref } from "@/lib/archive/filters";
import type { PublicCase } from "@/lib/data/public-case";
import { CASE_NOUN, formatQuantity } from "@/lib/formatting/plural";
import { countyCountPhrase, nationalSummary } from "@/lib/formatting/summary";
import { getCounty, type CountyCode } from "@/lib/geography/counties";
import { MAP_ASPECT_RATIO } from "@/lib/geography/map-data";
import { binsFor } from "@/lib/map/color-scale";
import { casesInCounty, coverageGapsFor, summarize } from "@/lib/statistics/aggregate";
import { parsePeriodKey, periodPhrase, type PeriodKey, type PeriodOption, type YearRange } from "@/lib/statistics/periods";
import type { CoverageGap } from "@/types/case";
import { CountyBottomSheet } from "./CountyBottomSheet";
import { CountyPopover } from "./CountyPopover";
import { CountySelect } from "./CountySelect";
import { MapLegend } from "./MapLegend";
import { MapTooltip, type MapTooltipHandle } from "./MapTooltip";
import { PeriodSelector } from "./PeriodSelector";
import { RomaniaMap } from "./RomaniaMap";

export interface MapExplorerProps {
  cases: PublicCase[];
  periodOptions: PeriodOption[];
  /** Period shown first. */
  initialPeriod: PeriodKey;
  currentYear: number;
  range: YearRange | null;
  coverageGaps: CoverageGap[];
}

interface Selection {
  code: CountyCode;
  anchor: Element;
  /** Where the county was chosen, so focus can go back there. */
  from: "map" | "list";
  /** Whether focus moves into the county window. */
  takeFocus: boolean;
}

/**
 * The homepage's first screen: title, summary sentence, period, county list
 * and the map with its legend. Choosing a county (on the map or in the list)
 * opens its cases. All numbers are derived from `cases` for the period.
 */
export function MapExplorer({ cases, periodOptions, initialPeriod, currentYear, range, coverageGaps }: MapExplorerProps) {
  const [periodKey, setPeriodKey] = useState<PeriodKey>(initialPeriod);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [hovered, setHovered] = useState<CountyCode | null>(null);
  const compact = useMediaQuery(COMPACT_LAYOUT_QUERY);
  const tooltipRef = useRef<MapTooltipHandle>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pathElements = useRef(new Map<CountyCode, SVGPathElement>());

  const period = useMemo(() => parsePeriodKey(periodKey) ?? { kind: "all" as const }, [periodKey]);
  const summary = useMemo(() => summarize(cases, period), [cases, period]);
  const noCoverage = useMemo(() => coverageGapsFor(coverageGaps, period), [coverageGaps, period]);
  const bins = binsFor(period);
  const sentence = nationalSummary(summary.total, period, currentYear, range);
  const phrase = periodPhrase(period, range);

  // Close any open window when the route is hidden by <Activity>.
  useLayoutEffect(() => () => setSelection(null), []);

  const getLabel = useCallback(
    (code: CountyCode) => {
      const name = getCounty(code).name;
      if (noCoverage.has(code)) return `${name}: fără acoperire ${phrase}`;
      return `${name}: ${countyCountPhrase(summary.byCounty[code], period, range).toLowerCase()}`;
    },
    [noCoverage, phrase, summary.byCounty, period, range],
  );

  const registerElement = useCallback((code: CountyCode, el: SVGPathElement | null) => {
    if (el) pathElements.current.set(code, el);
    else pathElements.current.delete(code);
  }, []);

  const handleSelect = useCallback((code: CountyCode, element: SVGElement) => {
    const anchor = pathElements.current.get(code) ?? element;
    setSelection((current) => (current?.code === code ? null : { code, anchor, from: "map", takeFocus: true }));
  }, []);

  const handleHoverChange = useCallback((code: CountyCode | null, event?: PointerEvent<SVGElement>) => {
    setHovered(code);
    if (event) tooltipRef.current?.moveTo(event.clientX, event.clientY);
  }, []);

  const handlePointerMove = useCallback((event: PointerEvent<SVGElement>) => {
    if (event.pointerType === "mouse") tooltipRef.current?.moveTo(event.clientX, event.clientY);
  }, []);

  const handleListSelect = useCallback((code: CountyCode | null, browsing: boolean) => {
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

  const county = selection ? getCounty(selection.code) : null;
  const windowProps = county && {
    county,
    cases: noCoverage.has(county.code) ? [] : casesInCounty(cases, county.code, period),
    summary: noCoverage.has(county.code)
      ? `Fără acoperire sistematică ${phrase}`
      : countyCountPhrase(summary.byCounty[county.code], period, range),
    coverageNote: noCoverage.has(county.code) ? "Județul nu a fost monitorizat sistematic în această perioadă." : null,
    archiveHref: archiveHref({ county: county.code, year: period.kind === "year" ? period.year : null }),
  };

  const hoveredCounty = hovered && !selection ? getCounty(hovered) : null;

  return (
    <Container
      as="section"
      wide
      aria-labelledby="harta-titlu"
      className="grid pt-7 lg:min-h-[min(100svh-var(--header-height),52rem)] lg:grid-cols-[23.4375rem_minmax(0,1fr)] lg:content-center lg:gap-x-14 lg:py-4 xl:gap-x-[6.25rem]"
    >
      <div className="lg:self-center lg:pb-7">
        <p className="eyebrow">Harta cazurilor</p>
        <h1
          id="harta-titlu"
          className="mt-2.5 font-serif text-[2.75rem] leading-[1.1] tracking-[-0.05em] sm:text-[3.5rem] lg:text-[4.5rem]"
        >
          Femicidul <br />
          în România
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
            counts={summary.byCounty}
            noCoverage={noCoverage}
            selected={selection?.code ?? null}
            onSelect={handleListSelect}
            onEnterWindow={() => document.querySelector<HTMLElement>("[role=dialog] h2")?.focus()}
          />
        </div>
        <p className="mt-3 text-[1rem] leading-[1.5625rem] text-ink-2 md:max-w-[23.4375rem]">
          Selectează un județ pe hartă sau din listă pentru a citi articolele despre fiecare caz.
        </p>
      </div>

      <div className="mt-13 min-w-0 lg:mt-0 lg:self-center">
        <a
          href="#dupa-harta"
          className="sr-only focus:not-sr-only focus:mb-3 focus:block focus:w-fit focus:rounded-full focus:bg-accent-dark focus:px-4 focus:py-2 focus:text-sm focus:text-white"
        >
          Sari peste hartă
        </a>
        {/* The map takes the column's width, but never more height than the first screen has. */}
        <div
          className="mx-auto lg:mr-0"
          style={{ maxWidth: `max(26rem, calc((100svh - var(--header-height) - 7.5rem) * ${MAP_ASPECT_RATIO.toFixed(4)}))` }}
        >
          <RomaniaMap
            counts={summary.byCounty}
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
        <div id="dupa-harta" className="mt-6 lg:mt-8">
          <MapLegend bins={bins} showNoCoverage={noCoverage.size > 0} />
          {summary.unassigned > 0 && (
            <p className="mt-4 text-center text-[0.9375rem] leading-6 text-muted">
              {formatQuantity(summary.unassigned, CASE_NOUN)}{" "}
              {summary.unassigned === 1 ? "nu are județul identificat și nu apare" : "nu au județul identificat și nu apar"} pe hartă.
            </p>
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
              : countyCountPhrase(summary.byCounty[hoveredCounty.code], period, range)
        }
      />

      {selection && windowProps && !compact && (
        <CountyPopover anchor={selection.anchor} takeFocus={selection.takeFocus} onClose={close} {...windowProps} />
      )}
      {selection && windowProps && compact && <CountyBottomSheet onClose={close} {...windowProps} />}
    </Container>
  );
}
