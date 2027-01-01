import type { Metadata } from "next";
import { SITE_DESCRIPTION, SITE_NAME } from "./site";

/** Title of the homepage and of any page without its own. */
export const SITE_TITLE = `${SITE_NAME} — Harta cazurilor de femicid`;

/** What Facebook, WhatsApp and others show for a shared link. The picture is drawn by `npm run share:image`. */
export const SITE_OPEN_GRAPH = {
  type: "website",
  locale: "ro_RO",
  siteName: SITE_NAME,
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  images: [{ url: "/share.jpg", width: 1200, height: 630, alt: "Harta României pe județe și titlul „Femicidul în România”, femicid.ro" }],
} satisfies Metadata["openGraph"];

interface PageMetadata {
  title: string;
  description: string;
  /**
   * The page's only address, for search engines. Left out on the pages whose
   * filters are in the address (/cazuri, /statistici): Facebook opens this
   * address instead of the shared one, which would drop the filters.
   */
  canonical?: string;
}

/** Title and description of a page, also for shared links. */
export function pageMetadata({ title, description, canonical }: PageMetadata): Metadata {
  return {
    title,
    description,
    ...(canonical ? { alternates: { canonical } } : {}),
    openGraph: { ...SITE_OPEN_GRAPH, title: `${title} — ${SITE_NAME}`, description },
  };
}
