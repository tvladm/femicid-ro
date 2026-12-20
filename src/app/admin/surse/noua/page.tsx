import type { Metadata } from "next";
import { DetectSourceForm, SourceForm } from "@/components/admin/ingestion/forms";
import { AdminPage, PageHeading, Section, TextLink } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COUNTIES_BY_NAME } from "@/lib/geography/counties";

// Session-dependent page: always rendered per request.
export const instant = false;
// Detection fetches a few pages from the site, with pauses between requests.
export const maxDuration = 60;

export const metadata: Metadata = { title: "Sursă nouă" };

export default async function NewSourcePage() {
  await requireAdmin("admin");
  const counties = COUNTIES_BY_NAME.map((c) => ({ code: c.code, name: c.name }));
  return (
    <AdminPage narrow>
      <TextLink href="/admin/surse">← Surse</TextLink>
      <div className="mt-3">
        <PageHeading
          title="Sursă nouă"
          lead="Sursele sunt citite politicos: se respectă robots.txt, se folosesc cereri condiționate și pauze între cereri. Nu se stochează textul articolelor."
        />
      </div>
      <Section
        title="Detectare automată"
        description="Introduceți doar adresa site-ului. Platforma caută fluxul RSS (pentru articolele noi) și fișierele sitemap (pentru arhivă) și creează sursele corespunzătoare."
      >
        <DetectSourceForm counties={counties} />
      </Section>
      <Section title="Configurare manuală" description="Pentru o adresă cunoscută: flux, sitemap, pagină de listă sau o căutare GDELT.">
        <SourceForm
          counties={counties}
          initial={{
            name: "",
            kind: "rss",
            feedUrl: "",
            homepageUrl: "",
            searchQuery: "",
            linkPattern: "",
            scope: "national",
            countyCode: "",
            enabled: false,
            monitor: true,
            termsCheckedAt: null,
            pollIntervalHours: 3,
            maxItemsPerRun: 100,
            notes: "",
          }}
        />
      </Section>
    </AdminPage>
  );
}
