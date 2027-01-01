import type { MetadataRoute } from "next";
import { getSiteUrl, isIndexingAllowed } from "@/lib/config/site";

const PUBLIC_PATHS = ["/", "/moldova", "/cazuri", "/statistici", "/metodologie", "/confidentialitate", "/contact", "/ajutor"];

/** Populated only for an indexable production build with a configured domain. */
export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSiteUrl();
  if (!siteUrl || !isIndexingAllowed()) return [];
  return PUBLIC_PATHS.map((path) => ({ url: new URL(path, siteUrl).toString() }));
}
