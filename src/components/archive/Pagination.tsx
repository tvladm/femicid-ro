"use client";

import type { MouseEvent } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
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

  const base = "inline-flex h-11 min-w-11 items-center justify-center rounded-full text-[1rem] transition-colors duration-150";
  const step = `${base} gap-2 px-4`;

  return (
    <nav aria-label="Paginare" className="border-t border-line pt-8">
      <ul className="flex items-center justify-between gap-1 sm:justify-start">
        <li className="sm:-ml-4">
          {page > 1 ? (
            <a href={hrefFor(page - 1)} onClick={handle(page - 1)} className={`${step} text-wine hover:bg-tint`} rel="prev">
              <ArrowLeft aria-hidden strokeWidth={2} className="size-4" />
              <span className="max-md:sr-only">Înapoi</span>
            </a>
          ) : (
            <span aria-hidden className={`${step} text-muted/60`}>
              <ArrowLeft strokeWidth={2} className="size-4" />
              <span className="max-md:hidden">Înapoi</span>
            </span>
          )}
        </li>
        <li className="text-[1rem] text-ink-2 sm:hidden">
          Pagina {page} din {pageCount}
        </li>
        {pageWindow(page, pageCount).map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} aria-hidden className="px-1 text-muted max-sm:hidden">
              …
            </li>
          ) : (
            <li key={p} className="max-sm:hidden">
              <a
                href={hrefFor(p)}
                onClick={handle(p)}
                aria-current={p === page ? "page" : undefined}
                aria-label={`Pagina ${p}`}
                className={`${base} ${p === page ? "bg-tint font-semibold text-accent" : "text-wine hover:bg-tint"}`}
              >
                {p}
              </a>
            </li>
          ),
        )}
        <li>
          {page < pageCount ? (
            <a href={hrefFor(page + 1)} onClick={handle(page + 1)} className={`${step} text-wine hover:bg-tint`} rel="next">
              <span className="max-md:sr-only">Înainte</span>
              <ArrowRight aria-hidden strokeWidth={2} className="size-4" />
            </a>
          ) : (
            <span aria-hidden className={`${step} text-muted/60`}>
              <span className="max-md:hidden">Înainte</span>
              <ArrowRight strokeWidth={2} className="size-4" />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
