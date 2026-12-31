"use client";

import { useEffect, useState } from "react";

export interface TocItem {
  id: string;
  label: string;
}

/** A section counts as being read once its top is this close to the top of the window. */
const READING_LINE = 180;
/** Scrolling caused by a click must not move the mark away from the clicked item. */
const CLICK_GRACE_MS = 700;

/**
 * Numbered list of the page's sections with the current one in crimson. Also
 * opens a collapsed section when a link or the address points at it, on
 * every screen size (the list itself is only shown on large ones).
 */
export function TableOfContents({ items, className = "" }: { items: TocItem[]; className?: string }) {
  const [current, setCurrent] = useState(items[0]?.id);

  useEffect(() => {
    let heldUntil = 0;

    const open = (id: string) => {
      const section = document.getElementById(id);
      if (!section || !items.some((item) => item.id === id)) return;
      if (section instanceof HTMLDetailsElement) section.open = true;
      heldUntil = performance.now() + CLICK_GRACE_MS;
      setCurrent(id);
    };
    const openFromAddress = () => open(decodeURIComponent(window.location.hash.slice(1)));
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (link?.hash && link.origin === window.location.origin && link.pathname === window.location.pathname) open(decodeURIComponent(link.hash.slice(1)));
    };
    const onScroll = () => {
      if (performance.now() < heldUntil) return;
      const passed = items.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= READING_LINE);
      setCurrent((passed.at(-1) ?? items[0])?.id);
    };

    openFromAddress();
    window.addEventListener("hashchange", openFromAddress);
    document.addEventListener("click", onClick);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("hashchange", openFromAddress);
      document.removeEventListener("click", onClick);
      window.removeEventListener("scroll", onScroll);
    };
  }, [items]);

  return (
    <nav aria-label="Pe această pagină" className={className}>
      <p className="eyebrow">Pe această pagină</p>
      <ol className="-mt-[0.1875rem]">
        {items.map((item, i) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              aria-current={current === item.id ? "location" : undefined}
              className={`flex min-h-[2.8125rem] items-center gap-[1.0625rem] text-[1.125rem] leading-6 transition-colors duration-150 hover:text-accent ${
                current === item.id ? "text-accent" : "text-ink-2"
              }`}
            >
              <span aria-hidden className="w-[1.375rem] shrink-0">
                {String(i + 1).padStart(2, "0")}
              </span>
              {item.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
