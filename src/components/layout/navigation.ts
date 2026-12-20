export interface NavItem {
  href: string;
  label: string;
}

/** Primary navigation. Phase 1: future sections lead to intentional placeholder pages. */
export const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/", label: "Hartă" },
  { href: "/cazuri", label: "Cazuri" },
  { href: "/statistici", label: "Statistici" },
  { href: "/despre", label: "Despre proiect" },
];

export const HELP_NAV: NavItem = { href: "/ajutor", label: "Ai nevoie de ajutor?" };

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
