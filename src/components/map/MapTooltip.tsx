"use client";

import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";

export interface MapTooltipHandle {
  /** Moves the tooltip near the given viewport coordinates (no React render). */
  moveTo: (clientX: number, clientY: number) => void;
}

interface MapTooltipProps {
  title: string | null;
  detail: string;
  hint: string;
}

const OFFSET = 16;
const MARGIN = 8;

/**
 * Lightweight cursor-following tooltip. Position updates are applied
 * imperatively on pointer move to keep hovering smooth; it flips to the other
 * side of the cursor near viewport edges so it never leaves the screen.
 */
export const MapTooltip = forwardRef<MapTooltipHandle, MapTooltipProps>(function MapTooltip(
  { title, detail, hint },
  ref,
) {
  const elRef = useRef<HTMLDivElement>(null);
  const last = useRef<[number, number] | null>(null);

  const place = (x: number, y: number) => {
    const el = elRef.current;
    if (!el) return;
    last.current = [x, y];
    const { offsetWidth: w, offsetHeight: h } = el;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    let left = x + OFFSET;
    let top = y + OFFSET;
    if (left + w + MARGIN > vw) left = x - OFFSET - w;
    if (top + h + MARGIN > vh) top = y - OFFSET - h;
    left = Math.max(MARGIN, Math.min(left, vw - w - MARGIN));
    top = Math.max(MARGIN, Math.min(top, vh - h - MARGIN));
    el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  };

  useImperativeHandle(ref, () => ({ moveTo: place }), []);

  // Re-measure when content changes (size may differ between counties).
  useLayoutEffect(() => {
    if (title && last.current) place(...last.current);
  }, [title, detail]);

  return (
    <div
      ref={elRef}
      aria-hidden="true"
      className={`pointer-events-none fixed top-0 left-0 z-30 max-w-[17rem] rounded-sm border border-line bg-surface px-3.5 py-2.5 shadow-[var(--shadow-float)] transition-opacity duration-150 ${
        title ? "opacity-100" : "opacity-0"
      }`}
    >
      {title && (
        <>
          <p className="text-[0.9375rem] leading-tight font-semibold text-ink">{title}</p>
          <p className="tabular mt-1 text-[0.875rem] leading-snug text-ink-2">{detail}</p>
          <p className="mt-1.5 text-[0.75rem] leading-snug text-muted">{hint}</p>
        </>
      )}
    </div>
  );
});
