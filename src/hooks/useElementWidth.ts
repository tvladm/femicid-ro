"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Measures an element's content width. Charts render at their real pixel
 * width (crisp text, no SVG scaling); `fallback` is used on the server and
 * until the first measurement.
 */
export function useElementWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}
