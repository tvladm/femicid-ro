"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { Wordmark } from "./Wordmark";
import { HELP_NAV, PRIMARY_NAV, isActivePath } from "./navigation";

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close the mobile menu after navigation (derived-state pattern, no effect).
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMenuOpen(false);
  }

  // Reset when the route is hidden by <Activity> (cacheComponents navigation).
  useLayoutEffect(() => () => setMenuOpen(false), []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-page">
      <div className="mx-auto flex h-[var(--header-height)] w-full max-w-[1360px] items-center justify-between gap-6 px-5 sm:px-8 lg:px-10">
        <Wordmark />

        <nav aria-label="Navigație principală" className="hidden h-full items-stretch md:flex">
          <ul className="flex h-full items-stretch gap-1 lg:gap-3">
            {PRIMARY_NAV.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href} className="flex">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center px-3 text-[0.9375rem] transition-colors duration-150 after:absolute after:inset-x-3 after:-bottom-px after:h-[2px] after:transition-colors after:duration-150 ${
                      active
                        ? "text-ink after:bg-burgundy"
                        : "text-ink-2 after:bg-transparent hover:text-ink hover:after:bg-line-strong"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href={HELP_NAV.href}
            aria-current={isActivePath(pathname, HELP_NAV.href) ? "page" : undefined}
            className="hidden rounded-sm border border-burgundy/70 px-3.5 py-[7px] text-[0.875rem] leading-none font-medium text-burgundy transition-colors duration-150 hover:border-burgundy hover:bg-burgundy-soft sm:inline-flex aria-[current=page]:bg-burgundy-soft"
          >
            {HELP_NAV.label}
          </Link>
          <button
            ref={buttonRef}
            type="button"
            className="-mr-2 inline-flex size-11 items-center justify-center rounded-sm text-ink md:hidden"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-label={menuOpen ? "Închide meniul" : "Deschide meniul"}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X size={22} strokeWidth={1.6} aria-hidden /> : <Menu size={22} strokeWidth={1.6} aria-hidden />}
          </button>
        </div>
      </div>

      <div
        id={menuId}
        hidden={!menuOpen}
        className="border-t border-line bg-page md:hidden"
      >
        <nav aria-label="Navigație principală (mobil)" className="px-5 pt-2 pb-5 sm:px-8">
          <ul className="divide-y divide-line">
            {PRIMARY_NAV.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`flex min-h-12 items-center text-[1.0625rem] ${active ? "font-medium text-burgundy" : "text-ink"}`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
          <Link
            href={HELP_NAV.href}
            onClick={() => setMenuOpen(false)}
            className="mt-3 flex min-h-12 items-center justify-center rounded-sm border border-burgundy/70 text-[1rem] font-medium text-burgundy"
          >
            {HELP_NAV.label}
          </Link>
        </nav>
      </div>
    </header>
  );
}
