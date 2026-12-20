"use client";

import { COUNTIES_BY_NAME, type CountyCode } from "@/lib/geography/counties";
import type { CountyCounts } from "@/lib/statistics/aggregate";

interface CountyIndexProps {
  counts: CountyCounts;
  noCoverage: ReadonlySet<CountyCode>;
  periodLabel: string;
  onSelect: (code: CountyCode) => void;
}

/**
 * Text alternative to the map: every county with its count, selectable
 * without precise pointing (also the easiest way to reach small units such
 * as Bucharest and Ilfov on phones).
 */
export function CountyIndex({ counts, noCoverage, periodLabel, onSelect }: CountyIndexProps) {
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-xs text-[0.8125rem] text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
        <span className="link-underline">Vezi lista județelor</span>
      </summary>
      <div className="mt-4 border-t border-line pt-4">
        <p className="mb-3 text-[0.8125rem] text-muted">Cazuri documentate pe județe, {periodLabel}.</p>
        <ul className="grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-6">
          {COUNTIES_BY_NAME.map((c) => {
            const missing = noCoverage.has(c.code);
            return (
              <li key={c.code}>
                <button
                  type="button"
                  onClick={() => onSelect(c.code)}
                  className="flex min-h-9 w-full items-center justify-between gap-3 border-b border-line/70 text-left text-[0.875rem] text-ink hover:text-burgundy"
                >
                  <span>{c.name}</span>
                  <span className="tabular text-ink-2">{missing ? "—" : counts[c.code]}</span>
                  {missing && <span className="sr-only">fără acoperire</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
