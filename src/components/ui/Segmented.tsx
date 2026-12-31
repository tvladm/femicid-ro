"use client";

import { useRef, type KeyboardEvent } from "react";

export interface Segment<K extends string> {
  key: K;
  label: string;
}

interface SegmentedProps<K extends string> {
  items: readonly Segment<K>[];
  value: K;
  onChange: (key: K) => void;
  /** Accessible name of the group. */
  label: string;
  /** "tabs" controls panels (`tabId`/`panelId`); "radio" picks one value. */
  kind?: "radio" | "tabs";
  tabId?: (key: K) => string;
  panelId?: string;
}

/**
 * Pink pill with one white segment for the current choice. A radio group or
 * a tab list for assistive technology: one tab stop, arrow keys move.
 */
export function Segmented<K extends string>({ items, value, onChange, label, kind = "radio", tabId, panelId }: SegmentedProps<K>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(0, items.findIndex((item) => item.key === value));
  const tabs = kind === "tabs";

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    let next = index;
    if (step) next = (index + step + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else return;
    e.preventDefault();
    onChange(items[next].key);
    buttons.current[next]?.focus();
  };

  return (
    <div
      role={tabs ? "tablist" : "radiogroup"}
      aria-label={label}
      className="inline-flex max-w-full gap-0.5 rounded-full bg-tint p-[0.3125rem] md:gap-1.5"
    >
      {items.map((item, i) => {
        const current = item.key === value;
        return (
          <button
            key={item.key}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role={tabs ? "tab" : "radio"}
            id={tabs ? tabId?.(item.key) : undefined}
            aria-checked={tabs ? undefined : current}
            aria-selected={tabs ? current : undefined}
            aria-controls={tabs && current ? panelId : undefined}
            tabIndex={current ? 0 : -1}
            onClick={() => onChange(item.key)}
            onKeyDown={onKeyDown}
            className={`h-[2.375rem] shrink rounded-full px-[clamp(0.4375rem,3.2vw,0.75rem)] text-[clamp(0.8125rem,3.7vw,0.875rem)] whitespace-nowrap text-wine transition-[background-color,box-shadow] duration-150 focus-visible:rounded-full md:h-[2.625rem] md:px-[1.3125rem] md:text-[1rem] ${
              current ? "bg-surface font-bold shadow-[var(--shadow-thumb)]" : "hover:bg-tint-strong"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
