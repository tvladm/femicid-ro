"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export interface AdminNavLink {
  href: string;
  label: string;
  /** New messages waiting behind the link. */
  unread?: number;
}

export function AdminNavLinks({ links }: { links: AdminNavLink[] }) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On phones the menu scrolls sideways: keep the current page's link in view.
  useEffect(() => {
    const el = nav.current;
    const link = el?.querySelector<HTMLElement>("[aria-current=page]");
    if (el && link) el.scrollLeft = link.offsetLeft - el.offsetLeft - (el.clientWidth - link.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav ref={nav} aria-label="Administrare" className="mt-3 w-full overflow-x-auto border-b border-line [scrollbar-width:none]">
      <ul className="flex gap-x-7">
        {links.map((l) => {
          const current = l.href === "/admin" ? pathname === "/admin" : pathname.startsWith(l.href);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={current ? "page" : undefined}
                className={`block border-b-2 py-3 text-[1rem] whitespace-nowrap transition-colors duration-150 ${
                  current ? "border-accent font-semibold text-accent" : "border-transparent text-ink hover:text-accent"
                }`}
              >
                {l.label}{" "}
                {Boolean(l.unread) && (
                  <span className="ml-1 inline-block min-w-6 rounded-full bg-accent-dark px-1.5 text-center text-[0.8125rem] leading-6 font-semibold text-white">
                    {l.unread}
                    <span className="sr-only">{l.unread === 1 ? " nou" : " noi"}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
