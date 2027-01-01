"use client";

import { forwardRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { CaseRow } from "@/components/cases/CaseRow";
import { QUIET_PILL } from "@/components/ui/Pill";
import { PillSelect } from "@/components/ui/PillSelect";
import { activeFilterTags, monthGroupLabel } from "@/lib/archive/describe";
import { activeFilterCount, type ArchiveFilters, type Page } from "@/lib/archive/filters";
import { getAgeGroup, getRelationship } from "@/lib/classification/categories";
import type { PublicCase } from "@/lib/data/public-case";
import { CASE_NOUN, formatNumber, formatQuantity, quantityNoun } from "@/lib/formatting/plural";
import { Pagination } from "./Pagination";

interface ArchiveResultsProps {
  filters: ArchiveFilters;
  page: Page<PublicCase>;
  /** Number of matching cases (all pages). */
  total: number;
  /** Number of published cases in the country. */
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
  const filtered = activeFilterCount(filters) > 0;
  const tags = activeFilterTags(filters);
  const groups = groupByMonth(page.items);

  return (
    <section aria-labelledby="rezultate-titlu" className="mt-12 md:mt-16">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <h2 ref={headingRef} id="rezultate-titlu" tabIndex={-1} className="title-section scroll-mt-6 outline-none">
            {formatNumber(total)} {quantityNoun(total, CASE_NOUN)}
          </h2>
          <p role="status" className="text-[1rem] text-ink-2">
            {[
              filtered && `din ${formatNumber(totalAll)} documentate`,
              total > 0 && page.pageCount > 1 && `afișate ${page.start}–${page.end}`,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>
        <PillSelect
          look="plain"
          aria-label="Ordonare"
          text={SORT_LABELS[filters.sort]}
          value={filters.sort}
          onChange={(e) => onChange({ sort: e.target.value as ArchiveFilters["sort"] })}
        >
          {Object.entries(SORT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </PillSelect>
      </div>

      {filtered && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          {tags.length > 0 && (
            <ul aria-label="Alte filtre active" className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <li key={tag.label}>
                  <button
                    type="button"
                    onClick={() => onChange(tag.clears)}
                    className="inline-flex min-h-9 items-center gap-2 rounded-full bg-tint py-1.5 pr-3 pl-4 text-left text-[0.9375rem] text-wine transition-colors duration-150 hover:bg-tint-strong"
                  >
                    <span>{tag.label}</span>
                    <X aria-hidden strokeWidth={2} className="size-3.5 shrink-0" />
                    <span className="sr-only">(elimină filtrul)</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={onReset} className="link-underline min-h-9 text-[0.9375rem] text-accent">
            Resetează filtrele
          </button>
        </div>
      )}

      {(coverageNote || unknownDateExcluded > 0) && (
        <div className="mt-5 max-w-[44rem] space-y-1.5 text-[1rem] leading-6 text-ink-2">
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
        <EmptyBox
          title="Niciun caz nu corespunde criteriilor selectate."
          action={
            filtered && (
              <button type="button" onClick={onReset} className={`${QUIET_PILL} mt-6 bg-tint-strong hover:bg-line-strong`}>
                Arată toate cazurile
              </button>
            )
          }
          className="mt-8"
        >
          Încearcă o căutare mai scurtă sau elimină unele filtre. Absența cazurilor documentate nu înseamnă că astfel de incidente nu au avut
          loc.
        </EmptyBox>
      ) : (
        <>
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`luna-${group.key}`} className="mt-12 first-of-type:mt-9">
              <h3 id={`luna-${group.key}`} className="eyebrow pb-4">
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
        </>
      )}
    </section>
  );
});

/** Stands where the list would be. */
export function EmptyBox({ title, action, className, children }: { title: string; action?: ReactNode; className: string; children: ReactNode }) {
  return (
    <div className={`rounded-box bg-wash px-6 py-8 md:px-12 md:py-11 ${className}`}>
      <p className="title-small">{title}</p>
      <p className="mt-3 max-w-[40rem] text-[1.0625rem] leading-7 text-ink-2">{children}</p>
      {action}
    </div>
  );
}

const SORT_LABELS: Record<ArchiveFilters["sort"], string> = {
  recent: "Cele mai recente",
  oldest: "Cele mai vechi",
};

function ArchiveCaseItem({ item }: { item: PublicCase }) {
  const details = caseDetails(item);
  return (
    <CaseRow item={item} headingLevel="h4">
      {details.length > 0 && (
        <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-0.5 text-[0.9375rem] leading-6 text-ink-2">
          {details.map(([term, value]) => (
            <div key={term} className="flex gap-1.5">
              <dt className="text-muted">{term}:</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </CaseRow>
  );
}

/**
 * Known classifications only; unknown values are left out of the list rather
 * than shown as negatives. Ages appear as groups, never exact values. Next to
 * the place and the date a relationship can point to one person, who is often
 * only a suspect, so nobody is called the perpetrator here.
 */
function caseDetails(item: PublicCase): [string, string][] {
  const out: [string, string][] = [];
  if (item.victimCount !== null && item.victimCount > 1) out.push(["Victime", String(item.victimCount)]);
  const knownAges = [...new Set(item.victimAgeGroups.filter((g) => g !== "unknown"))];
  if (knownAges.length > 0) {
    out.push([item.victimAgeGroups.length > 1 ? "Victimele" : "Victima", knownAges.map((g) => getAgeGroup(g).label).join(", ")]);
  }
  if (item.relationship) out.push(["Relația cu victima", getRelationship(item.relationship).label.toLowerCase()]);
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
