"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { FILLED_PILL } from "@/components/ui/Pill";
import { SiteLink } from "@/components/ui/SiteLink";
import { Wordmark } from "./Wordmark";
import { CONTACT_NAV, HELP_NAV, PRIMARY_NAV, isActivePath } from "./navigation";

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  const menuId = useId();
  const headerRef = useRef<HTMLElement>(null);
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
    const onPress = (e: PointerEvent) => {
      if (e.target instanceof Node && !headerRef.current?.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress);
    };
  }, [menuOpen]);

  return (
    <header ref={headerRef} className="relative z-40">
      {/* Both sides are equally wide, so the menu stands in the middle of the page. */}
      <Container wide className="flex h-[var(--header-height)] items-center justify-between gap-3">
        <div className="flex lg:flex-1">
          <Wordmark />
        </div>

        <nav aria-label="Navigație principală" className="hidden lg:block">
          <ul className="flex items-center gap-10">
            {PRIMARY_NAV.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <SiteLink
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative block py-2 text-[1.0625rem] leading-6 tracking-[-0.018em] transition-colors duration-150 after:absolute after:inset-x-0 after:top-full after:h-0.5 ${
                      active ? "font-bold text-accent after:bg-accent" : "text-ink hover:text-accent"
                    }`}
                  >
                    {item.label}
                  </SiteLink>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex items-center justify-end gap-4 max-[22.99rem]:gap-2 xs:gap-9 lg:flex-1 lg:gap-0">
          <SiteLink
            href={HELP_NAV.href}
            aria-current={isActivePath(pathname, HELP_NAV.href) ? "page" : undefined}
            className={`${FILLED_PILL} h-[2.375rem] gap-2 pr-2.5 pl-3 text-[0.8125rem] md:h-12 md:gap-3 md:pr-[1.125rem] md:pl-[1.4375rem] md:text-[1rem]`}
          >
            <span className="max-[22.49rem]:hidden">{HELP_NAV.label}</span>
            <span className="hidden max-[22.49rem]:inline">Ajutor</span>
            <ArrowUpRight aria-hidden strokeWidth={1.75} className="size-[0.9375rem] md:size-[1.125rem]" />
          </SiteLink>
          <button
            ref={buttonRef}
            type="button"
            className="-mr-2.5 inline-flex size-11 items-center justify-center rounded-full text-ink lg:hidden"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-label={menuOpen ? "Închide meniul" : "Deschide meniul"}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? (
              <X aria-hidden strokeWidth={1.75} className="size-6" />
            ) : (
              <Menu aria-hidden strokeWidth={1.75} className="size-6" />
            )}
          </button>
        </div>
      </Container>

      <div id={menuId} hidden={!menuOpen} className="absolute inset-x-4 top-[calc(100%-0.25rem)] sm:right-8 sm:left-auto sm:w-80 lg:hidden">
        <nav
          aria-label="Navigație principală (mobil)"
          className="rounded-lg border border-line bg-surface px-6 py-2 shadow-[var(--shadow-float)]"
        >
          <ul className="divide-y divide-line">
            {[...PRIMARY_NAV, CONTACT_NAV].map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <SiteLink
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`flex min-h-14 items-center text-[1.125rem] ${active ? "font-bold text-accent" : "text-ink"}`}
                  >
                    {item.label}
                  </SiteLink>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </header>
  );
}
