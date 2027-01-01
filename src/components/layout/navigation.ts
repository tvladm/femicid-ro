export interface NavItem {
  href: string;
  label: string;
}

/** In the main menu and in the footer. */
export const CONTACT_NAV: NavItem = { href: "/contact", label: "Contact" };

/** Primary navigation. */
export const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/", label: "Hartă" },
  { href: "/cazuri", label: "Cazuri" },
  { href: "/statistici", label: "Statistici" },
  { href: "/metodologie", label: "Metodologie" },
  CONTACT_NAV,
];

export const HELP_NAV: NavItem = { href: "/ajutor", label: "Ai nevoie de ajutor?" };

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname === "/moldova";
  return pathname === href || pathname.startsWith(`${href}/`);
}
