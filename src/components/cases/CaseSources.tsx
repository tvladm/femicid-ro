"use client";

import { useId, useState } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { ExternalLink } from "@/components/cases/ExternalLink";
import type { PublicSource } from "@/lib/data/public-case";
import { formatRomanianDate } from "@/lib/formatting/dates";
import { SOURCE_NOUN, quantityNoun } from "@/lib/formatting/plural";

/**
 * Expandable list of the additional sources documenting the same incident.
 * Additional articles never count as additional cases.
 */
export function OtherSources({ sources, className = "" }: { sources: PublicSource[]; className?: string }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const extra = sources.length;
  if (extra === 0) return null;

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={() => setExpanded((v) => !v)}
        className="inline-flex items-center gap-1 rounded-xs text-[0.8125rem] text-ink-2 hover:text-ink"
      >
        {extra === 1 ? "Încă o sursă" : `Alte ${extra} ${quantityNoun(extra, SOURCE_NOUN)}`}
        <ChevronDown
          size={14}
          strokeWidth={1.75}
          aria-hidden
          className={`transition-transform duration-150 ${expanded ? "rotate-180" : ""}`}
        />
      </button>
      <ul id={listId} hidden={!expanded} className="mt-2 space-y-2 border-l border-line pl-3">
        {sources.map((s) => (
          <li key={s.url}>
            <ExternalLink
              href={s.url}
              className="group block text-[0.8125rem] leading-snug text-ink transition-colors hover:text-burgundy"
            >
              {s.title}
              <ArrowUpRight size={12} strokeWidth={2} aria-hidden className="ml-1 inline-block text-muted group-hover:text-burgundy" />
            </ExternalLink>
            <p className="mt-0.5 text-[0.75rem] text-muted">
              {s.publicationName} · <time dateTime={s.publishedOn}>{formatRomanianDate(s.publishedOn)}</time>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
