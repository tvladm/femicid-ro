"use client";

import { useRef, type KeyboardEvent } from "react";

export interface Segment<K extends string> {
  key: K;
  label: string;
}

export const SEGMENTED_TRACK = "inline-flex max-w-full gap-0.5 rounded-full bg-tint p-[0.3125rem] md:gap-1.5";

export function segmentClass(current: boolean): string {
  return `inline-flex h-[2.375rem] shrink items-center justify-center rounded-full px-[clamp(0.4375rem,3.2vw,0.75rem)] text-[clamp(0.8125rem,3.7vw,0.875rem)] whitespace-nowrap transition-[background-color,box-shadow] duration-150 focus-visible:rounded-full md:h-[2.625rem] md:px-[1.3125rem] md:text-[1rem] ${
    current ? "bg-surface font-bold shadow-[var(--shadow-thumb)]" : "text-wine hover:bg-tint-strong"
  }`;
}

const LOOKS = {
  pill: { track: SEGMENTED_TRACK, item: (current: boolean) => `${segmentClass(current)} ${current ? "text-wine" : ""}` },
  underline: {
    track: "flex max-w-full flex-wrap gap-x-[clamp(0.875rem,4.6vw,2.25rem)]",
    item: (current: boolean) =>
      `relative h-11 text-[1rem] whitespace-nowrap transition-colors duration-150 after:absolute after:inset-x-0 after:bottom-0.5 after:h-0.5 md:text-[1.0625rem] ${
        current ? "font-bold text-accent after:bg-accent" : "text-ink hover:text-accent"
      }`,
  },
};

interface SegmentedProps<K extends string> {
  items: readonly Segment<K>[];
  value: K;
  onChange: (key: K) => void;
  /** Accessible name of the group. */
  label: string;
  /** "tabs" controls panels (`tabId`/`panelId`); "radio" picks one value. */
  kind?: "radio" | "tabs";
  /** "pill": a white segment on a pink track. "underline": plain text, the current one underlined. */
  look?: keyof typeof LOOKS;
  tabId?: (key: K) => string;
  panelId?: string;
}

/**
 * One line of choices with the current one marked. A radio group or a tab
 * list for assistive technology: one tab stop, arrow keys move.
 */
export function Segmented<K extends string>({
  items,
  value,
  onChange,
  label,
  kind = "radio",
  look = "pill",
  tabId,
  panelId,
}: SegmentedProps<K>) {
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
      className={LOOKS[look].track}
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
            className={LOOKS[look].item(current)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
