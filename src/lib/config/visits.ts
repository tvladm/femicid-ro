/**
 * What is counted of a visit (VisitCounter): the address of its first page,
 * without the filters and the words somebody searched for. /confidentialitate
 * says so: keep them in step.
 */

/** The address to count, or null for a page opened from another page of the site: its visit began there. */
export function countedAddress(url: string, referrer: string): string | null {
  const { origin, pathname } = new URL(url);
  return referrer.startsWith(`${origin}/`) ? null : origin + pathname;
}
