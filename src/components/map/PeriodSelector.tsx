"use client";

import { PillSelect } from "@/components/ui/PillSelect";
import { Segmented } from "@/components/ui/Segmented";
import type { PeriodKey, PeriodOption } from "@/lib/statistics/periods";

interface PeriodSelectorProps {
  options: readonly PeriodOption[];
  value: PeriodKey;
  onChange: (key: PeriodKey) => void;
}

/** More options than this no longer fit on one line and become a list. */
const MAX_SEGMENTS = 5;
const LABEL = "Perioada afișată pe hartă";

export function PeriodSelector({ options, value, onChange }: PeriodSelectorProps) {
  if (options.length <= MAX_SEGMENTS) {
    return <Segmented look="underline" items={options} value={value} onChange={onChange} label={LABEL} />;
  }
  return (
    <PillSelect
      aria-label={LABEL}
      text={options.find((o) => o.key === value)?.label ?? ""}
      value={value}
      onChange={(e) => onChange(e.target.value as PeriodKey)}
    >
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.label}
        </option>
      ))}
    </PillSelect>
  );
}
