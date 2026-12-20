"use client";

import { useId, useRef, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import type { PeriodKey, PeriodOption } from "@/lib/statistics/periods";

interface PeriodSelectorProps {
  options: readonly PeriodOption[];
  value: PeriodKey;
  onChange: (key: PeriodKey) => void;
  /** Accessible name of the control. */
  label?: string;
}

/** Up to this many options render as a segmented control; more use a dropdown. */
const MAX_SEGMENTS = 6;

/**
 * Compact period selector. A text-only segmented control (radio group with
 * arrow-key navigation) while the number of years is small, otherwise a
 * native, fully accessible <select>.
 */
export function PeriodSelector({ options, value, onChange, label = "Perioada afișată pe hartă" }: PeriodSelectorProps) {
  const labelId = useId();
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);

  if (options.length > MAX_SEGMENTS) {
    return (
      <label className="relative inline-flex items-center gap-2 text-[0.875rem] text-ink-2">
        <span>Perioada</span>
        <span className="relative">
          <select
            value={value}
            onChange={(e) => onChange(e.target.value as PeriodKey)}
            className="appearance-none rounded-sm border border-line-strong bg-surface py-1.5 pr-8 pl-3 text-[0.875rem] text-ink"
          >
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown size={15} aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted" />
        </span>
      </label>
    );
  }

  const index = Math.max(0, options.findIndex((o) => o.key === value));

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    let next = index;
    if (delta) next = (index + delta + options.length) % options.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = options.length - 1;
    else return;
    e.preventDefault();
    onChange(options[next].key);
    buttonsRef.current[next]?.focus();
  };

  return (
    <div className="flex items-center gap-3">
      <span id={labelId} className="sr-only">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex items-center gap-1 border-b border-line">
        {options.map((o, i) => {
          const checked = o.key === value;
          return (
            <button
              key={o.key}
              ref={(el) => {
                buttonsRef.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => onChange(o.key)}
              onKeyDown={onKeyDown}
              className={`tabular relative -mb-px min-h-10 px-2.5 text-[0.875rem] transition-colors duration-150 sm:px-3 ${
                checked
                  ? "font-medium text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:bg-burgundy sm:after:inset-x-3"
                  : "text-muted hover:text-ink"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
