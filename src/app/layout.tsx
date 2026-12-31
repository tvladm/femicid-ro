import type { Metadata, Viewport } from "next";
import { DM_Sans, Lora } from "next/font/google";
import { SITE_DESCRIPTION, SITE_NAME, getSiteUrl, isIndexingAllowed } from "@/lib/config/site";
import "./globals.css";

/** Headings, the wordmark and case headlines. */
const lora = Lora({
  subsets: ["latin", "latin-ext"],
  variable: "--font-lora",
  display: "swap",
});

/** Everything else. */
const dmSans = DM_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-dm-sans",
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
  themeColor: "#fefcfd",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/**
 * Document shell shared by the public site ("(site)" route group) and the
 * administration area ("admin"), which have separate layouts.
 */
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ro" className={`${lora.variable} ${dmSans.variable}`}>
      <body className="flex min-h-svh flex-col">
        <a
          href="#continut"
          className="sr-only z-50 rounded-full bg-accent-dark px-5 py-2.5 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Sari la conținut
        </a>
        {children}
      </body>
    </html>
  );
}
