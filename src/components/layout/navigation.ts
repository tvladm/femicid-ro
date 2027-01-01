export interface NavItem {
  href: string;
  label: string;
}

/** Primary navigation. */
export const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/", label: "Hartă" },
  { href: "/cazuri", label: "Cazuri" },
  { href: "/statistici", label: "Statistici" },
  { href: "/metodologie", label: "Metodologie" },
];

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname === "/moldova";
  return pathname === href || pathname.startsWith(`${href}/`);
}
