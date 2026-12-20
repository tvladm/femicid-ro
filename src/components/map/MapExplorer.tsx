"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { COMPACT_LAYOUT_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { archiveHref } from "@/lib/archive/filters";
import type { PublicCase } from "@/lib/data/public-case";
import { formatRomanianDate } from "@/lib/formatting/dates";
import { CASE_NOUN, formatQuantity } from "@/lib/formatting/plural";
import { countyCountPhrase, nationalSummary } from "@/lib/formatting/summary";
import { getCounty, type CountyCode } from "@/lib/geography/counties";
import { MAP_ASPECT_RATIO } from "@/lib/geography/map-data";
import { casesInCounty, coverageGapsFor, summarize } from "@/lib/statistics/aggregate";
import {
  parsePeriodKey,
  periodPhrase,
  type PeriodKey,
  type PeriodOption,
  type YearRange,
} from "@/lib/statistics/periods";
import type { CoverageGap } from "@/types/case";
import { CountyBottomSheet } from "./CountyBottomSheet";
import { CountyIndex } from "./CountyIndex";
import { CountyPopover } from "./CountyPopover";
import { MapLegend } from "./MapLegend";
import { MapTooltip, type MapTooltipHandle } from "./MapTooltip";
import { PeriodSelector } from "./PeriodSelector";
import { RomaniaMap } from "./RomaniaMap";

export interface MapExplorerProps {
  cases: PublicCase[];
  periodOptions: PeriodOption[];
  currentYear: number;
  range: YearRange | null;
  coverageGaps: CoverageGap[];
  lastUpdated: string | null;
  demo: boolean;
}

interface Selection {
  code: CountyCode;
  anchor: Element;
}

/**
 * Interactive homepage section: national summary sentence, period selector,
 * choropleth map, tooltip, county popover / bottom sheet and legend. All
 * numbers are derived from `cases` for the selected period.
 */
export function MapExplorer({
  cases,
  periodOptions,
  currentYear,
  range,
  coverageGaps,
  lastUpdated,
  demo,
}: MapExplorerProps) {
  const [periodKey, setPeriodKey] = useState<PeriodKey>(periodOptions[0]?.key ?? "all");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [hovered, setHovered] = useState<CountyCode | null>(null);
  const compact = useMediaQuery(COMPACT_LAYOUT_QUERY);
  const tooltipRef = useRef<MapTooltipHandle>(null);
  const pathElements = useRef(new Map<CountyCode, SVGPathElement>());

  const period = useMemo(() => parsePeriodKey(periodKey) ?? { kind: "all" as const }, [periodKey]);
  const summary = useMemo(() => summarize(cases, period), [cases, period]);
  const noCoverage = useMemo(() => coverageGapsFor(coverageGaps, period), [coverageGaps, period]);
  const sentence = nationalSummary(summary.total, period, currentYear, range);
  const phrase = periodPhrase(period, range);

  // Close any open popover when the route is hidden by <Activity>.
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
    setSelection((current) => (current?.code === code ? null : { code, anchor }));
  }, []);

  const handleHoverChange = useCallback((code: CountyCode | null, event?: PointerEvent<SVGElement>) => {
    setHovered(code);
    if (event) tooltipRef.current?.moveTo(event.clientX, event.clientY);
  }, []);

  const handlePointerMove = useCallback((event: PointerEvent<SVGElement>) => {
    if (event.pointerType === "mouse") tooltipRef.current?.moveTo(event.clientX, event.clientY);
  }, []);

  const handleIndexSelect = useCallback((code: CountyCode) => {
    const anchor = pathElements.current.get(code);
    if (!anchor) return;
    anchor.scrollIntoView({ block: "center", behavior: "smooth" });
    setSelection({ code, anchor });
  }, []);

  const close = useCallback(() => {
    setSelection((current) => {
      // Return focus to the county when focus was inside the closing panel
      // (Escape, close button). Clicks elsewhere keep their own focus.
      const active = document.activeElement;
      const focusWasInPanel = !active || active === document.body || active.closest("[role=dialog]");
      if (current && focusWasInPanel) {
        const path = pathElements.current.get(current.code);
        requestAnimationFrame(() => path?.focus({ preventScroll: true }));
      }
      return null;
    });
  }, []);

  const selectedCounty = selection ? getCounty(selection.code) : null;
  const panelProps = selectedCounty
    ? {
        county: selectedCounty,
        cases: noCoverage.has(selectedCounty.code) ? [] : casesInCounty(cases, selectedCounty.code, period),
        summary: noCoverage.has(selectedCounty.code)
          ? `Fără acoperire sistematică ${phrase}`
          : countyCountPhrase(summary.byCounty[selectedCounty.code], period, range),
        coverageNote: noCoverage.has(selectedCounty.code)
          ? "Județul nu a fost monitorizat sistematic în această perioadă."
          : null,
        archiveHref: archiveHref({ county: selectedCounty.code, year: period.kind === "year" ? period.year : null }),
      }
    : null;

  const hoveredCounty = hovered && !selection ? getCounty(hovered) : null;
  const tooltipDetail = hoveredCounty
    ? noCoverage.has(hoveredCounty.code)
      ? `Fără acoperire ${phrase}`
      : countyCountPhrase(summary.byCounty[hoveredCounty.code], period, range)
    : "";

  return (
    <div>
      <p
        className="mx-auto max-w-[54rem] text-center text-[1.0625rem] leading-relaxed text-balance text-ink-2 sm:text-[1.125rem]"
        aria-live="polite"
        aria-atomic="true"
      >
        {sentence.before}
        <strong className="tabular font-semibold text-burgundy">{sentence.emphasis}</strong>
        {sentence.after}
      </p>

      <div className="mt-3 flex justify-center sm:mt-4">
        <PeriodSelector
          options={periodOptions}
          value={periodKey}
          onChange={(key) => setPeriodKey(key)}
        />
      </div>

      <a
        href="#dupa-harta"
        className="sr-only focus:not-sr-only focus:mx-auto focus:mt-3 focus:block focus:w-fit focus:rounded-sm focus:bg-ink focus:px-3 focus:py-1.5 focus:text-sm focus:text-white"
      >
        Sari peste hartă
      </a>

      <div
        className="relative mx-auto mt-4 sm:mt-5"
        style={{
          width: `min(100%, max(560px, calc((100svh - var(--map-chrome, 300px)) * ${MAP_ASPECT_RATIO.toFixed(4)})))`,
          aspectRatio: MAP_ASPECT_RATIO.toFixed(4),
        }}
      >
        <RomaniaMap
          counts={summary.byCounty}
          noCoverage={noCoverage}
          selected={selection?.code ?? null}
          getLabel={getLabel}
          onSelect={handleSelect}
          onHoverChange={handleHoverChange}
          onPointerMove={handlePointerMove}
          registerElement={registerElement}
        />
      </div>

      <div id="dupa-harta" className="mx-auto mt-5 max-w-[1100px] border-t border-line pt-4 sm:mt-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-8">
          <MapLegend showNoCoverage={noCoverage.size > 0} />
          <div className="flex flex-col gap-1 text-[0.8125rem] text-muted md:items-end md:text-right">
            {demo && <p className="font-medium text-burgundy-dark">Date fictive, generate pentru demonstrație.</p>}
            {lastUpdated && (
              <p>
                Ultima actualizare: <time dateTime={lastUpdated}>{formatRomanianDate(lastUpdated)}</time>
              </p>
            )}
          </div>
        </div>
        {summary.unassigned > 0 && (
          <p className="mt-3 text-[0.8125rem] text-muted">
            {formatQuantity(summary.unassigned, CASE_NOUN)} {summary.unassigned === 1 ? "documentat" : "documentate"} {phrase}{" "}
            {summary.unassigned === 1 ? "nu are județul identificat și nu apare" : "nu au județul identificat și nu apar"} pe hartă.
          </p>
        )}
        <div className="mt-3">
          <CountyIndex
            counts={summary.byCounty}
            noCoverage={noCoverage}
            periodLabel={phrase}
            onSelect={handleIndexSelect}
          />
        </div>
      </div>

      <MapTooltip
        ref={tooltipRef}
        title={hoveredCounty?.name ?? null}
        detail={tooltipDetail}
        hint="Apasă pentru a vedea cazurile"
      />

      {selection && panelProps && !compact && (
        <CountyPopover key="popover" anchor={selection.anchor} onClose={close} {...panelProps} />
      )}
      {selection && panelProps && compact && <CountyBottomSheet onClose={close} {...panelProps} />}
    </div>
  );
}
