"use client";

import { forwardRef } from "react";
import { X } from "lucide-react";
import { CaseDate, PublishedOn } from "@/components/cases/CaseDate";
import { HeadlineText } from "@/components/cases/CaseRow";
import { ExternalLink } from "@/components/cases/ExternalLink";
import { PillLink } from "@/components/ui/Pill";
import type { PublicCase } from "@/lib/data/public-case";
import type { Region } from "@/lib/geography/countries";

export interface CountyCasesPanelProps {
  county: Region;
  cases: PublicCase[];
  /** "4 cazuri documentate în 2026" */
  summary: string;
  /** Present when the county had no systematic monitoring coverage. */
  coverageNote: string | null;
  /** Null while the archive has no case from the whole country. */
  archiveHref: string | null;
  onClose: () => void;
  titleId: string;
}

/**
 * County case list shared by the desktop window and the mobile bottom sheet.
 * Headlines are the primary element; each opens the original source.
 */
export const CountyCasesPanel = forwardRef<HTMLHeadingElement, CountyCasesPanelProps>(function CountyCasesPanel(
  { county, cases, summary, coverageNote, archiveHref, onClose, titleId },
  headingRef,
) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4">
        <div className="min-w-0">
          <h2 ref={headingRef} id={titleId} tabIndex={-1} className="font-display text-[1.75rem] leading-9 outline-none">
            {county.name}
          </h2>
          <p className="mt-0.5 text-[0.9375rem] leading-6 text-ink-2">{summary}</p>
          {coverageNote && <p className="mt-1 text-[0.875rem] leading-5 text-muted">{coverageNote}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mt-1 -mr-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-wine transition-colors duration-150 hover:bg-tint focus-visible:rounded-full"
          aria-label={`Închide lista pentru ${county.name}`}
        >
          <X aria-hidden strokeWidth={1.75} className="size-5" />
        </button>
      </div>

      {cases.length > 0 ? (
        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto overscroll-contain border-t border-line px-6">
          {cases.map((item) => (
            <CaseListItem key={item.id} item={item} />
          ))}
        </ul>
      ) : (
        <div className="border-t border-line px-6 py-5">
          <p className="text-[1rem] leading-6">
            {coverageNote ? "Nu există date pentru perioada selectată." : "Nu există cazuri documentate pentru perioada selectată."}
          </p>
          <p className="mt-2 text-[0.875rem] leading-5 text-muted">
            Absența cazurilor documentate nu înseamnă că astfel de incidente nu au avut loc.
          </p>
        </div>
      )}

      {archiveHref && (
        <div className="border-t border-line p-4">
          <PillLink href={archiveHref} className="w-full">
            Vezi toate cazurile din {county.name}
          </PillLink>
        </div>
      )}
    </div>
  );
});

function CaseListItem({ item }: { item: PublicCase }) {
  return (
    <li className="py-4">
      <p className="text-[0.875rem] leading-5 text-muted">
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
        className="group mt-1 block text-[1rem] leading-6 font-medium text-pretty transition-colors duration-150 hover:text-accent"
      >
        <HeadlineText title={item.title} />
      </ExternalLink>
    </li>
  );
}
