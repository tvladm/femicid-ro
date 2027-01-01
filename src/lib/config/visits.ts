/**
 * What is counted of a visit (VisitCounter): the address of its first page,
 * without the filters and the words somebody searched for. The help page is
 * never counted. /confidentialitate says so: keep them in step.
 */

export const UNCOUNTED_PAGE = "/ajutor";

/** The address to count, or null. A page opened from another page of the site belongs to a visit that began there. */
export function countedAddress(url: string, referrer: string): string | null {
  const { origin, pathname } = new URL(url);
  if (pathname === UNCOUNTED_PAGE || referrer.startsWith(`${origin}/`)) return null;
  return origin + pathname;
}
