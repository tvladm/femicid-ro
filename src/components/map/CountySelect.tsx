"use client";

import { useRef } from "react";
import { PillSelect } from "@/components/ui/PillSelect";
import type { Region, RegionCode } from "@/lib/geography/countries";
import type { RegionCounts } from "@/lib/statistics/aggregate";

interface CountySelectProps {
  /** "Alege un județ" */
  label: string;
  /** Sorted by name. */
  regions: readonly Region[];
  /** Null leaves the numbers out. */
  counts: RegionCounts | null;
  noCoverage: ReadonlySet<RegionCode>;
  selected: RegionCode | null;
  /**
   * `browsing` is true when the value changed under the arrow keys of the
   * closed list: the county opens, but focus stays here until Enter or Tab.
   */
  onSelect: (code: RegionCode | null, browsing: boolean) => void;
  /** Moves focus into the open county window. */
  onEnterWindow: () => void;
}

/**
 * Every county with its number of cases: the same choice as on the map,
 * without precise pointing.
 */
export function CountySelect({ label, regions, counts, noCoverage, selected, onSelect, onEnterWindow }: CountySelectProps) {
  const browsing = useRef(false);

  return (
    <PillSelect
      data-county-list
      aria-label={label}
      text={regions.find((r) => r.code === selected)?.name ?? label}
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
      onChange={(e) => onSelect((e.target.value || null) as RegionCode | null, browsing.current)}
    >
      <option value="">{label}</option>
      {regions.map((c) => (
        <option key={c.code} value={c.code}>
          {c.name}
          {noCoverage.has(c.code) ? " (fără acoperire)" : counts && ` (${counts[c.code] ?? 0})`}
        </option>
      ))}
    </PillSelect>
  );
}
