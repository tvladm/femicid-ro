"use client";

import { useRef } from "react";
import { PillSelect } from "@/components/ui/PillSelect";
import { COUNTIES_BY_NAME, getCounty, type CountyCode } from "@/lib/geography/counties";
import type { CountyCounts } from "@/lib/statistics/aggregate";

interface CountySelectProps {
  counts: CountyCounts;
  noCoverage: ReadonlySet<CountyCode>;
  selected: CountyCode | null;
  /**
   * `browsing` is true when the value changed under the arrow keys of the
   * closed list: the county opens, but focus stays here until Enter or Tab.
   */
  onSelect: (code: CountyCode | null, browsing: boolean) => void;
  /** Moves focus into the open county window. */
  onEnterWindow: () => void;
}

/**
 * Every county with its number of cases: the same choice as on the map,
 * without precise pointing.
 */
export function CountySelect({ counts, noCoverage, selected, onSelect, onEnterWindow }: CountySelectProps) {
  const browsing = useRef(false);

  return (
    <PillSelect
      data-county-list
      aria-label="Alege un județ"
      text={selected ? getCounty(selected).name : "Alege un județ"}
      value={selected ?? ""}
      onPointerDown={() => {
        browsing.current = false;
      }}
      onKeyDown={(e) => {
        if (selected && (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey))) {
          e.preventDefault();
          onEnterWindow();
          return;
        }
        browsing.current = e.key.startsWith("Arrow") && !e.altKey;
      }}
      onChange={(e) => onSelect((e.target.value || null) as CountyCode | null, browsing.current)}
    >
      <option value="">Alege un județ</option>
      {COUNTIES_BY_NAME.map((c) => (
        <option key={c.code} value={c.code}>
          {c.name} ({noCoverage.has(c.code) ? "fără acoperire" : counts[c.code]})
        </option>
      ))}
    </PillSelect>
  );
}
