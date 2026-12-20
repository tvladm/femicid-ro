"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  DEFAULT_FILTERS,
  MAX_QUERY_LENGTH,
  activeFilterCount,
  applyArchiveFilters,
  countUnknownDateExclusions,
  indexCases,
  paginate,
  parseArchiveParams,
  serializeArchiveFilters,
  type ArchiveFilters,
} from "@/lib/archive/filters";
import type { PublicCase } from "@/lib/data/public-case";
import { getCounty } from "@/lib/geography/counties";
import type { CoverageGap } from "@/types/case";
import { ArchiveFiltersPanel } from "./ArchiveFiltersPanel";
import { ArchiveResults } from "./ArchiveResults";
import { ArchiveSearch } from "./ArchiveSearch";

export interface ArchiveExplorerProps {
  cases: PublicCase[];
  /** Years with data, ascending. */
  years: number[];
  coverageGaps: CoverageGap[];
  /** Bounds for the date inputs ("YYYY-MM-DD"). */
  minDate: string;
  maxDate: string;
}

const SEARCH_URL_DELAY_MS = 300;

function urlFor(f: ArchiveFilters): string {
  const qs = serializeArchiveFilters(f);
  return qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
}

/**
 * Client island for the cases archive. The URL is the source of truth for
 * every filter (shareable links, back/forward). Only the search text is held
 * locally while typing, and written to the URL after a short pause.
 */
export function ArchiveExplorer({ cases, years, coverageGaps, minDate, maxDate }: ArchiveExplorerProps) {
  const searchParams = useSearchParams();
  const urlSearch = searchParams.toString();
  const urlFilters = useMemo(() => parseArchiveParams(new URLSearchParams(urlSearch)), [urlSearch]);

  // Search draft: follows the URL unless the user is typing in the field.
  const [draftQ, setDraftQ] = useState(urlFilters.q);
  const [prevUrlQ, setPrevUrlQ] = useState(urlFilters.q);
  const [searchFocused, setSearchFocused] = useState(false);
  if (urlFilters.q !== prevUrlQ) {
    setPrevUrlQ(urlFilters.q);
    if (!searchFocused) setDraftQ(urlFilters.q);
  }
  const filters = useMemo<ArchiveFilters>(
    () => (draftQ === urlFilters.q ? urlFilters : { ...urlFilters, q: draftQ, page: 1 }),
    [urlFilters, draftQ],
  );

  const [filtersOpen, setFiltersOpen] = useState(false);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const searchTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(searchTimer.current), []);

  /** Changes filters and returns to page 1 unless a page is given. */
  const update = useCallback(
    (patch: Partial<ArchiveFilters>) => {
      window.clearTimeout(searchTimer.current);
      const next = { ...filters, ...patch, page: patch.page ?? 1 };
      if (patch.q !== undefined) setDraftQ(patch.q);
      window.history.pushState(null, "", urlFor(next));
    },
    [filters],
  );

  /** Writes the search text to the URL, keeping the other filters as they are in the URL now. */
  const flushQuery = useCallback((q: string) => {
    window.clearTimeout(searchTimer.current);
    const current = parseArchiveParams(new URLSearchParams(window.location.search));
    if (current.q === q.slice(0, MAX_QUERY_LENGTH)) return;
    window.history.replaceState(null, "", urlFor({ ...current, q, page: 1 }));
  }, []);

  const updateQuery = useCallback(
    (q: string) => {
      setDraftQ(q);
      window.clearTimeout(searchTimer.current);
      searchTimer.current = window.setTimeout(() => flushQuery(q), SEARCH_URL_DELAY_MS);
    },
    [flushQuery],
  );

  const reset = useCallback(() => update({ ...DEFAULT_FILTERS, sort: filters.sort }), [update, filters.sort]);

  const goToPage = useCallback(
    (page: number) => {
      update({ page });
      // Move focus to the results so keyboard and screen-reader users land
      // on the new page instead of staying on the pagination control.
      requestAnimationFrame(() => {
        resultsHeadingRef.current?.focus({ preventScroll: true });
        resultsHeadingRef.current?.scrollIntoView({ block: "start" });
      });
    },
    [update],
  );

  const indexed = useMemo(() => indexCases(cases), [cases]);
  const deferred = useDeferredValue(filters);
  const matching = useMemo(() => applyArchiveFilters(indexed, deferred), [indexed, deferred]);
  const page = paginate(matching, deferred.page);
  const unknownDateExcluded = useMemo(() => countUnknownDateExclusions(indexed, deferred), [indexed, deferred]);

  const coverageNote = useMemo(() => {
    if (!deferred.county || deferred.year === null) return null;
    const gap = coverageGaps.find((g) => g.year === deferred.year);
    if (!gap?.countyCodes.includes(deferred.county)) return null;
    const county = getCounty(deferred.county);
    return `Pentru ${county.locative} nu a existat o monitorizare sistematică în ${deferred.year}. Lipsa cazurilor nu înseamnă lipsa incidentelor.`;
  }, [coverageGaps, deferred.county, deferred.year]);

  const filterCount = activeFilterCount(filters) - (filters.q.trim() ? 1 : 0);

  return (
    <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <div className="lg:col-start-2">
        <ArchiveSearch
          value={draftQ}
          onChange={updateQuery}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => {
            setSearchFocused(false);
            flushQuery(draftQ);
          }}
          onSubmit={() => flushQuery(draftQ)}
        />
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          aria-controls="filtre-arhiva"
          className="mt-3 inline-flex h-11 items-center gap-2 rounded-sm border border-line-strong bg-surface px-3.5 text-[0.9375rem] font-medium text-ink hover:border-ink-2 lg:hidden"
        >
          <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden />
          {filtersOpen ? "Ascunde filtrele" : "Filtre"}
          {filterCount > 0 && <span className="tabular text-burgundy">({filterCount})</span>}
        </button>
      </div>

      <aside
        id="filtre-arhiva"
        aria-label="Filtre"
        className={`${filtersOpen ? "block" : "hidden"} lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block`}
      >
        <ArchiveFiltersPanel
          filters={filters}
          years={years}
          minDate={minDate}
          maxDate={maxDate}
          onChange={update}
          onReset={reset}
        />
      </aside>

      <div className="min-w-0 lg:col-start-2">
        <ArchiveResults
          ref={resultsHeadingRef}
          filters={filters}
          page={page}
          total={matching.length}
          totalAll={cases.length}
          unknownDateExcluded={unknownDateExcluded}
          coverageNote={coverageNote}
          onChange={update}
          onReset={reset}
          onPage={goToPage}
        />
      </div>
    </div>
  );
}
