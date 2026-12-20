import type { Metadata } from "next";
import { SourceForm } from "@/components/admin/ingestion/forms";
import { AdminPage, PageHeading, TextLink } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Sursă nouă" };

export default async function NewSourcePage() {
  await requireAdmin("admin");
  return (
    <AdminPage narrow>
      <TextLink href="/admin/surse">← Surse</TextLink>
      <div className="mt-3">
        <PageHeading title="Sursă nouă" lead="Fluxul este citit politicos: respectă robots.txt, folosește cereri condiționate și pauze între cereri." />
      </div>
      <div className="mt-8">
        <SourceForm initial={{ name: "", feedUrl: "", homepageUrl: "", enabled: true, pollIntervalHours: 6, maxItemsPerRun: 50, notes: "" }} />
      </div>
    </AdminPage>
  );
}
