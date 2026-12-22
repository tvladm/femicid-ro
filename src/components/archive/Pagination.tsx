"use client";

import type { MouseEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { archiveHref, pageWindow, type ArchiveFilters } from "@/lib/archive/filters";

interface PaginationProps {
  page: number;
  pageCount: number;
  filters: ArchiveFilters;
  onPage: (page: number) => void;
}

/**
 * Page links are real URLs (shareable, work without JavaScript); with
 * JavaScript they update the list in place.
 */
export function Pagination({ page, pageCount, filters, onPage }: PaginationProps) {
  if (pageCount <= 1) return null;

  const hrefFor = (p: number) => archiveHref({ ...filters, page: p });
  const handle = (p: number) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onPage(p);
  };

  const base =
    "inline-flex h-10 min-w-9 items-center justify-center rounded-sm px-1.5 text-[0.9375rem] tabular transition-colors sm:min-w-10 sm:px-2";

  return (
    <nav aria-label="Paginare" className="mt-8 flex flex-wrap items-center justify-between gap-4">
      <p className="text-[0.875rem] text-ink-2">
        Pagina {page} din {pageCount}
      </p>
      <ul className="flex items-center gap-0.5 max-sm:w-full max-sm:justify-between sm:gap-1">
        <li>
          {page > 1 ? (
            <a href={hrefFor(page - 1)} onClick={handle(page - 1)} className={`${base} gap-1 text-ink hover:bg-wash`} rel="prev">
              <ChevronLeft size={16} strokeWidth={1.75} aria-hidden />
              <span className="max-sm:sr-only">Înapoi</span>
            </a>
          ) : (
            <span aria-hidden className={`${base} gap-1 text-muted`}>
              <ChevronLeft size={16} strokeWidth={1.75} />
              <span className="max-sm:hidden">Înapoi</span>
            </span>
          )}
        </li>
        {pageWindow(page, pageCount).map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} aria-hidden className="px-1 text-muted">
              …
            </li>
          ) : (
            <li key={p}>
              <a
                href={hrefFor(p)}
                onClick={handle(p)}
                aria-current={p === page ? "page" : undefined}
                aria-label={`Pagina ${p}`}
                className={`${base} ${p === page ? "bg-ink font-medium text-page" : "text-ink hover:bg-wash"}`}
              >
                {p}
              </a>
            </li>
          ),
        )}
        <li>
          {page < pageCount ? (
            <a href={hrefFor(page + 1)} onClick={handle(page + 1)} className={`${base} gap-1 text-ink hover:bg-wash`} rel="next">
              <span className="max-sm:sr-only">Înainte</span>
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
            </a>
          ) : (
            <span aria-hidden className={`${base} gap-1 text-muted`}>
              <span className="max-sm:hidden">Înainte</span>
              <ChevronRight size={16} strokeWidth={1.75} />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
