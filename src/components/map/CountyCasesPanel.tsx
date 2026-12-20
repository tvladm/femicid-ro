"use client";

import Link from "next/link";
import { forwardRef } from "react";
import { ArrowRight, ArrowUpRight, X } from "lucide-react";
import { CaseDate, PublishedOn } from "@/components/cases/CaseDate";
import { OtherSources } from "@/components/cases/CaseSources";
import { ExternalLink } from "@/components/cases/ExternalLink";
import type { PublicCase } from "@/lib/data/public-case";
import type { County } from "@/lib/geography/counties";

export interface CountyCasesPanelProps {
  county: County;
  cases: PublicCase[];
  /** "4 cazuri documentate în 2026" */
  summary: string;
  /** Present when the county had no systematic monitoring coverage. */
  coverageNote: string | null;
  archiveHref: string;
  onClose: () => void;
  titleId: string;
  /** Extra classes for the scrollable list region. */
  listClassName?: string;
}

/**
 * County case list shared by the desktop popover and the mobile bottom sheet.
 * Headlines are the primary element; each opens the original source.
 */
export const CountyCasesPanel = forwardRef<HTMLHeadingElement, CountyCasesPanelProps>(function CountyCasesPanel(
  { county, cases, summary, coverageNote, archiveHref, onClose, titleId, listClassName = "" },
  headingRef,
) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 pt-4 pb-3.5">
        <div className="min-w-0">
          <h2
            ref={headingRef}
            id={titleId}
            tabIndex={-1}
            className="font-serif text-[1.5rem] leading-tight font-medium tracking-[-0.01em] text-ink outline-none"
          >
            {county.name}
          </h2>
          <p className="tabular mt-1 text-[0.875rem] text-ink-2">{summary}</p>
          {coverageNote && <p className="mt-1 text-[0.8125rem] text-muted">{coverageNote}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mt-1 -mr-2.5 inline-flex size-10 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-wash hover:text-ink"
          aria-label={`Închide lista pentru ${county.name}`}
        >
          <X size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>

      {cases.length > 0 ? (
        <ul className={`min-h-0 flex-1 divide-y divide-line overflow-y-auto overscroll-contain px-5 ${listClassName}`}>
          {cases.map((item) => (
            <CaseListItem key={item.id} item={item} />
          ))}
        </ul>
      ) : (
        <div className="px-5 py-5">
          <p className="text-[0.9375rem] leading-relaxed text-ink">
            {coverageNote ? "Nu există date pentru perioada selectată." : "Nu există cazuri documentate pentru perioada selectată."}
          </p>
          <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
            Absența cazurilor documentate nu înseamnă că astfel de incidente nu au avut loc.
          </p>
        </div>
      )}

      <div className="border-t border-line px-5 py-3">
        <Link
          href={archiveHref}
          className="group inline-flex items-center gap-1.5 text-[0.875rem] font-medium text-burgundy hover:text-burgundy-dark"
        >
          Vezi toate cazurile din {county.name}
          <ArrowRight size={15} strokeWidth={1.75} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
});

function CaseListItem({ item }: { item: PublicCase }) {
  return (
    <li className="py-3.5">
      <p className="text-[0.8125rem] leading-snug text-muted">
        <CaseDate item={item} />
        <span aria-hidden> · </span>
        {item.primarySource.publicationName}
        {!item.referenceIsIncidentDate && (
          <>
            <span aria-hidden> · </span>
            <PublishedOn date={item.primarySource.publishedOn} />
          </>
        )}
      </p>
      <ExternalLink
        href={item.primarySource.url}
        className="group mt-1 block text-[0.9375rem] leading-snug font-medium text-ink transition-colors hover:text-burgundy"
      >
        {item.title}
        <ArrowUpRight
          size={14}
          strokeWidth={2}
          aria-hidden
          className="ml-1 inline-block -translate-y-px text-muted transition-colors group-hover:text-burgundy"
        />
      </ExternalLink>
      <OtherSources sources={item.otherSources} className="mt-2" />
    </li>
  );
}
