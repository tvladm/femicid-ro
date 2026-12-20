import type { Metadata, Viewport } from "next";
import { Inter, Newsreader } from "next/font/google";
import { DemoNotice } from "@/components/layout/DemoNotice";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SITE_DESCRIPTION, SITE_NAME, getSiteUrl, isDemoMode, isIndexingAllowed } from "@/lib/config/site";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin", "latin-ext"],
  variable: "--font-newsreader",
  display: "swap",
  style: ["normal", "italic"],
});

const inter = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-inter",
  display: "swap",
});

const siteUrl = getSiteUrl();
const indexable = isIndexingAllowed();

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: siteUrl } : {}),
  title: {
    default: `${SITE_NAME} — Harta cazurilor de femicid`,
    template: `%s — ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  // Demonstration, development and staging builds must never be indexed.
  robots: indexable ? { index: true, follow: true } : { index: false, follow: false, nocache: true },
  openGraph: {
    type: "website",
    locale: "ro_RO",
    siteName: SITE_NAME,
    title: `${SITE_NAME} — Harta cazurilor de femicid`,
    description: SITE_DESCRIPTION,
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#fbfaf8",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const demo = isDemoMode();
  return (
    <html lang="ro" className={`${newsreader.variable} ${inter.variable}`}>
      <body className="flex min-h-svh flex-col">
        <a
          href="#continut"
          className="sr-only z-50 rounded-sm bg-ink px-4 py-2 text-sm text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Sari la conținut
        </a>
        {demo && <DemoNotice />}
        <SiteHeader />
        <div id="continut" className="flex-1">
          {children}
        </div>
        <SiteFooter demo={demo} />
      </body>
    </html>
  );
}
