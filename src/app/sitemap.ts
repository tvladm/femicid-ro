import type { MetadataRoute } from "next";
import { getSiteUrl, isIndexingAllowed } from "@/lib/config/site";
import { COUNTRIES } from "@/lib/geography/countries";

const PUBLIC_PATHS = ["/", ...(COUNTRIES.md.listed ? ["/moldova"] : []), "/cazuri", "/statistici", "/metodologie", "/confidentialitate", "/ajutor"];

/** Populated only for an indexable production build with a configured domain. */
export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSiteUrl();
  if (!siteUrl || !isIndexingAllowed()) return [];
  return PUBLIC_PATHS.map((path) => ({ url: new URL(path, siteUrl).toString() }));
}
