import type { Metadata } from "next";
import { CatalogueImportForm } from "@/components/admin/ingestion/forms";
import { AdminPage, PageHeading, Section, TextLink } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { formatQuantity, SOURCE_NOUN } from "@/lib/formatting/plural";
import { getCounty } from "@/lib/geography/counties";
import { CATALOGUE, SCOPE_LABELS, type CatalogueEntry } from "@/lib/ingestion/catalogue";
import { importedCatalogueKeys } from "@/lib/ingestion/source-setup";

// Session-dependent page: always rendered per request.
export const instant = false;
// The import action checks a few dozen sites per request (with polite pauses).
export const maxDuration = 60;

export const metadata: Metadata = { title: "Catalogul de surse" };

const SITE_NOUN = { one: "site", many: "site-uri" };

const ORDER: CatalogueEntry["scope"][] = ["search", "national", "regional", "official"];

export default async function CataloguePage() {
  await requireAdmin("admin");
  const imported = await importedCatalogueKeys();
  const remaining = CATALOGUE.filter((e) => !imported.has(e.key)).length;
  return (
    <AdminPage>
      <TextLink href="/admin/surse">← Surse</TextLink>
      <div className="mt-3">
        <PageHeading
          title="Catalogul de surse"
          lead={`Listă de pornire cu ${formatQuantity(CATALOGUE.length, SITE_NOUN)}: publicații naționale și regionale, inspectoratele județene de poliție și căutarea GDELT. La import, fiecare site este verificat automat (robots.txt, flux RSS, sitemap); sursele găsite sunt create inactive.`}
        />
      </div>
      <Section
        title="Import"
        description={
          remaining
            ? `Neimportate: ${formatQuantity(remaining, SITE_NOUN)}. Un import verifică atâtea site-uri câte încap în aproximativ 45 de secunde; apăsați din nou pentru restul.`
            : "Toate site-urile din catalog au fost importate."
        }
      >
        <CatalogueImportForm remaining={remaining} />
      </Section>
      {ORDER.map((scope) => {
        const entries = CATALOGUE.filter((e) => e.scope === scope);
        return (
          <Section key={scope} title={`${SCOPE_LABELS[scope]} (${entries.length})`}>
            <ul className="grid gap-x-8 gap-y-1.5 text-[0.9375rem] sm:grid-cols-2 lg:grid-cols-3">
              {entries.map((e) => {
                const n = imported.get(e.key) ?? 0;
                return (
                  <li key={e.key} className="flex items-baseline justify-between gap-3 border-b border-line py-1.5">
                    <span className="min-w-0">
                      <span className="text-ink">{e.name}</span>
                      {e.county && scope === "regional" && <span className="text-[0.8125rem] text-muted"> · {getCounty(e.county).name}</span>}
                    </span>
                    <span className="shrink-0 text-[0.8125rem] text-muted">{n ? formatQuantity(n, SOURCE_NOUN) : "neimportat"}</span>
                  </li>
                );
              })}
            </ul>
          </Section>
        );
      })}
    </AdminPage>
  );
}
