"use client";

import { useState } from "react";
import { CASE_NOUN, formatQuantity } from "@/lib/formatting/plural";
import { getCounty, type CountyCode } from "@/lib/geography/counties";
import { ROMANIA_MAP } from "@/lib/geography/map-data";
import { NO_COVERAGE_STYLE, getCaseColor } from "@/lib/map/color-scale";

const { width, height, outline, counties } = ROMANIA_MAP;

/**
 * Small map beside the county list, in the homepage colours. A pointer
 * shortcut for the county filter only: the filter itself and the list next to
 * it carry the same information for keyboards and screen readers.
 */
export function CountyMap({
  counts,
  noCoverage,
  selected,
  onSelect,
}: {
  counts: ReadonlyMap<CountyCode, number>;
  noCoverage: ReadonlySet<CountyCode>;
  selected: CountyCode | null;
  onSelect: (code: CountyCode | null) => void;
}) {
  const [hovered, setHovered] = useState<CountyCode | null>(null);
  const read = hovered ?? selected;
  const outlined = [selected, hovered].filter((c): c is CountyCode => c !== null);

  return (
    <div aria-hidden>
      <svg viewBox={`-2 -2 ${width + 4} ${height + 4}`} className="block h-auto w-full select-none" onPointerLeave={() => setHovered(null)}>
        {counties.map((c) => (
          <path
            key={c.code}
            data-code={c.code}
            d={c.d}
            fill={noCoverage.has(c.code) ? NO_COVERAGE_STYLE.fill : getCaseColor(counts.get(c.code) ?? 0)}
            stroke="#ffffff"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            className="cursor-pointer"
            onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(c.code)}
            onClick={() => onSelect(selected === c.code ? null : c.code)}
          />
        ))}
        <path d={outline} fill="none" stroke="#c4c4c0" strokeWidth={0.9} vectorEffect="non-scaling-stroke" pointerEvents="none" />
        {outlined.map((code) => (
          <path
            key={code}
            d={counties.find((c) => c.code === code)!.d}
            fill="none"
            stroke="#161616"
            strokeWidth={code === selected ? 2 : 1.25}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        ))}
      </svg>
      <p className="mt-3 min-h-5 text-[0.8125rem] text-ink-2">
        {read
          ? `${getCounty(read).name}: ${noCoverage.has(read) ? "fără acoperire" : formatQuantity(counts.get(read) ?? 0, CASE_NOUN)}`
          : "Alege un județ pe hartă ca să vezi doar cifrele lui."}
      </p>
    </div>
  );
}
