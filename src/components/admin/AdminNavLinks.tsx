"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNavLinks({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Administrare">
      <ul className="flex flex-wrap gap-x-5 gap-y-1">
        {links.map((l) => {
          const current = l.href === "/admin" ? pathname === "/admin" : pathname.startsWith(l.href);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={current ? "page" : undefined}
                className={`text-[0.9375rem] underline-offset-[6px] hover:text-ink ${current ? "font-medium text-ink underline decoration-burgundy decoration-2" : "text-ink-2"}`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
