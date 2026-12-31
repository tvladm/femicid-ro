"use client";

import { forwardRef, useId } from "react";
import { ChevronDown, X } from "lucide-react";
import { CaseRow } from "@/components/cases/CaseRow";
import { activeFilterTags, monthGroupLabel } from "@/lib/archive/describe";
import { activeFilterCount, type ArchiveFilters, type Page } from "@/lib/archive/filters";
import { getAgeGroup, getArea, getRelationship } from "@/lib/classification/categories";
import type { PublicCase } from "@/lib/data/public-case";
import { CASE_NOUN, formatNumber, formatQuantity, quantityNoun } from "@/lib/formatting/plural";
import { Pagination } from "./Pagination";

interface ArchiveResultsProps {
  filters: ArchiveFilters;
  page: Page<PublicCase>;
  /** Number of matching cases (all pages). */
  total: number;
  /** Number of published cases in the archive. */
  totalAll: number;
  unknownDateExcluded: number;
  coverageNote: string | null;
  onChange: (patch: Partial<ArchiveFilters>) => void;
  onReset: () => void;
  onPage: (page: number) => void;
}

export const ArchiveResults = forwardRef<HTMLHeadingElement, ArchiveResultsProps>(function ArchiveResults(
  { filters, page, total, totalAll, unknownDateExcluded, coverageNote, onChange, onReset, onPage },
  headingRef,
) {
  const sortId = useId();
  const filtered = activeFilterCount(filters) > 0;
  const tags = activeFilterTags(filters);
  const groups = groupByMonth(page.items);

  return (
    <section aria-labelledby="rezultate-titlu">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2
            ref={headingRef}
            id="rezultate-titlu"
            tabIndex={-1}
            className="scroll-mt-[calc(var(--header-height)+1rem)] font-display text-[1.75rem] leading-tight text-ink outline-none"
          >
            <span className="tabular">{formatNumber(total)}</span> {quantityNoun(total, CASE_NOUN)}
          </h2>
          <p role="status" className="mt-1 text-[0.9375rem] text-ink-2">
            {filtered
              ? `${total === 1 ? "corespunde" : "corespund"} criteriilor selectate, din ${formatQuantity(totalAll, CASE_NOUN)} documentate`
              : "documentate în arhivă"}
            {total > 0 && page.pageCount > 1 && (
              <span className="text-muted">
                {" "}
                · afișate {page.start}–{page.end}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor={sortId} className="text-[0.875rem] text-ink-2">
            Ordonare
          </label>
          <div className="relative">
            <select
              id={sortId}
              value={filters.sort}
              onChange={(e) => onChange({ sort: e.target.value as ArchiveFilters["sort"] })}
              className="h-10 appearance-none rounded-sm border border-line-strong bg-surface pr-9 pl-3 text-[0.9375rem] text-ink hover:border-ink-2"
            >
              <option value="recent">Cele mai recente</option>
              <option value="oldest">Cele mai vechi</option>
            </select>
            <ChevronDown
              size={16}
              strokeWidth={1.75}
              aria-hidden
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"
            />
          </div>
        </div>
      </div>

      {tags.length > 0 && (
        <ul aria-label="Filtre active" className="mt-4 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <li key={tag.label}>
              <button
                type="button"
                onClick={() => onChange(tag.clears)}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-xs border border-line-strong bg-surface py-1 pr-2 pl-2.5 text-left text-[0.8125rem] text-ink hover:border-ink-2"
              >
                <span>{tag.label}</span>
                <X size={13} strokeWidth={2} aria-hidden className="shrink-0 text-muted" />
                <span className="sr-only">(elimină filtrul)</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {(coverageNote || unknownDateExcluded > 0) && (
        <div className="mt-4 space-y-1.5 text-[0.875rem] leading-relaxed text-ink-2">
          {coverageNote && <p>{coverageNote}</p>}
          {unknownDateExcluded > 0 && (
            <p>
              {unknownDateExcluded === 1
                ? "Un caz cu data incidentului necunoscută nu este inclus în intervalul de date."
                : `${formatQuantity(unknownDateExcluded, CASE_NOUN)} cu data incidentului necunoscută nu sunt incluse în intervalul de date.`}
            </p>
          )}
        </div>
      )}

      {total === 0 ? (
        <div className="py-10">
          <p className="font-display text-[1.375rem] leading-snug text-ink">Niciun caz nu corespunde criteriilor selectate.</p>
          <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-2">
            Încearcă o căutare mai scurtă sau elimină unele filtre. Absența cazurilor documentate nu înseamnă că astfel de
            incidente nu au avut loc.
          </p>
          {filtered && (
            <button
              type="button"
              onClick={onReset}
              className="mt-5 inline-flex h-10 items-center rounded-sm border border-line-strong bg-surface px-4 text-[0.9375rem] font-medium text-ink hover:border-ink-2"
            >
              Resetează filtrele
            </button>
          )}
        </div>
      ) : (
        <div>
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`luna-${group.key}`} className="mt-10 border-t-2 border-ink pt-3 first:mt-6">
              <h3 id={`luna-${group.key}`} className="pb-3 text-[1rem] font-semibold text-ink">
                {group.label}
              </h3>
              <ol>
                {group.items.map((item) => (
                  <ArchiveCaseItem key={item.id} item={item} />
                ))}
              </ol>
            </section>
          ))}
          <Pagination page={page.page} pageCount={page.pageCount} filters={filters} onPage={onPage} />
        </div>
      )}
    </section>
  );
});

function ArchiveCaseItem({ item }: { item: PublicCase }) {
  const details = caseDetails(item);
  return (
    <CaseRow item={item} headingLevel="h4">
      {details.length > 0 && (
        <dl className="flex flex-wrap gap-x-4 gap-y-1">
          {details.map(([term, value]) => (
            <div key={term} className="flex gap-1.5">
              <dt>{term}:</dt>
              <dd className="text-ink-2">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </CaseRow>
  );
}

/**
 * Known classifications only; unknown values are left out of the list rather
 * than shown as negatives. Ages appear as groups, never exact values.
 */
function caseDetails(item: PublicCase): [string, string][] {
  const out: [string, string][] = [];
  if (item.victimCount !== null && item.victimCount > 1) out.push(["Victime", String(item.victimCount)]);
  const knownAges = [...new Set(item.victimAgeGroups.filter((g) => g !== "unknown"))];
  if (knownAges.length > 0) {
    out.push([item.victimAgeGroups.length > 1 ? "Victimele" : "Victima", knownAges.map((g) => getAgeGroup(g).label).join(", ")]);
  }
  if (item.relationship) out.push(["Autorul", getRelationship(item.relationship).label.toLowerCase()]);
  if (item.areaType) out.push(["Mediu", getArea(item.areaType).label.replace("Mediu ", "")]);
  return out;
}

interface MonthGroup {
  key: string;
  label: string;
  items: PublicCase[];
}

/** Consecutive grouping, so the current sort order is preserved. */
function groupByMonth(items: readonly PublicCase[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const item of items) {
    const key = item.referenceDate.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, label: monthGroupLabel(item.referenceDate), items: [item] });
  }
  return groups;
}
